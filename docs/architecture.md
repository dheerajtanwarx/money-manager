# Money Manager — Architecture & Database Design (Phase 2)

Status: **proposal for review** · 2026-12-18 · builds on the Phase 1 analysis.

Confirmed inputs: one owner per account (own phones + web) · email + password login ·
web keeps a local SQLite replica · current cloud sync is test-only (may be redesigned) ·
local-only Android users keep working without an account.

---

## 1. Big picture

```
 Android (Expo)                      Browser (Next.js)
 ┌──────────────────────┐           ┌──────────────────────────┐
 │ RN screens           │           │ React DOM screens        │
 │ ── @mm/core ──────── │           │ ── @mm/core ──────────── │  same code:
 │ repos, logic, v_ledger│          │ repos, logic, v_ledger   │  logic, SQL,
 │ migrations, sync     │           │ migrations, sync         │  migrations,
 │ expo-sqlite adapter  │           │ sqlite-wasm (OPFS) worker│  sync engine
 └─────────┬────────────┘           └────────────┬─────────────┘
           │  HTTPS  /api/*  (push / pull / auth)│
           └────────────────┬────────────────────┘
                     ┌──────▼──────┐   Caddy: one domain, TLS
                     │ Hono API    │   /      → Next.js (web)
                     │ auth + sync │   /api/* → Hono (api)
                     └──────┬──────┘
                     ┌──────▼──────┐
                     │ MongoDB     │  accounts, sessions, records
                     │ Atlas       │
                     └─────────────┘
```

**Principle: every client is a full local-first replica; the server is the auth authority and a
sync hub.** The server stores rows and orders changes; it never computes balances. All money rules
run in one place, `@mm/core`, on whichever client shows them.

Why not a web app that reads MongoDB through a REST API? The totals, daily book, dashboard and reports are
SQLite SQL (`v_ledger` and the repo queries). Serving them from Mongo means rewriting that logic as
aggregations: two versions of the business rules that will drift. Running the same SQLite schema in the
browser keeps one version.

Trade-offs accepted:
- Financial data is cached in the browser (mitigations in §6).
- First web load downloads the account's full dataset. For one household or small business this is roughly
  1–10 MB and is fine.
- Web UI is new React DOM code; screens are not shared with RN. Business logic is shared, presentation is not.
  (Note: Expo's own web target could render the existing RN screens in a browser with far less UI work. It's
  mentioned once in case you want to weigh that against Next.js; the rest of this design works either way.)

---

## 2. Repository layout (npm workspaces)

```
/                     Expo app: stays where it is (no move, so no EAS/Metro path churn)
packages/core/        @mm/core: shared TypeScript, no React Native or Expo imports
  src/lib/            money, date, calc, id            (moved from src/lib)
  src/i18n/           en, hi, t()                       (repos use t() for rent notes)
  src/db/             types, defaults, migrations/, ledgerView, adapter.ts, schema manifest
  src/features/*/     logic.ts + repo.ts               (moved; screens stay in the app)
  src/sync/           triggers, outbox, apply-pull, HLC clock, engine
server/               Hono API in TypeScript (replaces server/src/index.js)
web/                  Next.js App Router
deploy/               docker-compose.yml, Caddyfile, .env.example
```

- The root `package.json` gains `"workspaces": ["packages/*", "server", "web"]`. Metro, Next.js
  (`transpilePackages`) and the server bundle consume `@mm/core` as TypeScript source, so there is no separate
  build step.
- **DB adapter** (`packages/core/src/db/adapter.ts`): the subset of the expo-sqlite API the repos already use
  (`getAllAsync`, `getFirstAsync`, `runAsync`, `execAsync`, `withTransactionAsync`). Repos change only one import:
  `getDb()` now comes from core, and each platform registers its provider at startup.
  - Android: `expo-sqlite` (it already satisfies the interface).
  - Web: a Web Worker running `@sqlite.org/sqlite-wasm` with the `opfs-sahpool` VFS (persistent, and needs no
    COOP/COEP headers), with calls queued so transactions never interleave.
  - Tests: the existing `src/test/sqliteAdapter.ts` (`node:sqlite`), moved to core.
- Platform-only code stays in the app: notifications, print/share statements, file backups, image picker,
  PIN lock and secure storage.
- The existing tests move with their files and must stay green (baseline: 131 passing, tsc clean).

Risk: Expo monorepo/Metro configuration changes between SDKs. Before touching it, the versioned SDK 58 monorepo
docs will be checked (AGENTS.md rule).

---

## 3. Sync protocol v2

### 3.1 Local bookkeeping (app migration 006)

Triggers stay the capture mechanism, so no repo needs to remember to "mark dirty". Two new internal tables
(never backed up, never synced):

```sql
sync_clock (id INTEGER PRIMARY KEY CHECK (id = 1), hlc INTEGER NOT NULL)        -- one row
sync_meta  (tbl TEXT, row_id TEXT, hlc INTEGER NOT NULL, dev TEXT NOT NULL,
            deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tbl, row_id))
sync_outbox(seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl, row_id, UNIQUE(tbl,row_id) ON CONFLICT REPLACE)  -- exists
sync_state (key TEXT PRIMARY KEY, value TEXT)  -- pull cursor, applying flag, account id
```

- **Clock:** a hybrid logical clock stored as one integer, `hlc = max(last + 1, now_ms)`. Each trigger bumps it
  in SQL: `UPDATE sync_clock SET hlc = MAX(hlc + 1, CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER))`.
  On pull, the clock advances to `max(local, incoming)`, so a device whose clock runs slow still orders its next
  edit after what it has seen.
- **Triggers** (rebuilt on every open, as today) on insert/update/delete write `sync_meta` (new hlc, own
  `deviceId`, `deleted` flag) and `sync_outbox`. They are skipped while `sync_state.applying = 1` (that is, while
  pulled changes are being applied) and while the device is not linked to an account.
- `deviceId`: random 128-bit id created once and stored in device-only settings.

### 3.2 Wire format

```
POST /api/sync/push   { schema, deviceId, changes: [{ t, id, hlc, dev, row | null }] }   ≤ 500 changes
  → { accepted: [ids], rejected: [{ t, id }], seq }     rejected = server already has a newer version
GET  /api/sync/pull?since=<seq>&limit=1000
  → { changes: [{ t, id, hlc, dev, row | null, seq }], next: <seq>, more: bool }
```

`row` is a flat map of column → string | number | null (today's format). `row: null` is a tombstone.

### 3.3 Conflict rule: row-level last-writer-wins

The version with the higher `(hlc, dev)` wins, compared on the server at push and on the client at pull. With
one owner, real conflicts are rare: the same record edited on two devices while both were offline. The later
edit wins and nothing is merged field by field.

Specific cases:

| Case | Result |
|---|---|
| Same row edited on phone and web while offline | The newer edit (by HLC) wins on both sides. |
| Row deleted on A, edited on B later | The edit wins (it is newer), so the row comes back with B's values. |
| Row edited on B, deleted on A later | The delete wins. |
| Parent deleted on A, child added on B | The parent's delete cascades locally on B when pulled; B's outbox then sends the child's delete. Result: deleted everywhere, no orphan. |
| Older app version writes a row | The server merges with `$set`, so columns this version doesn't know keep their values (§4). |

### 3.4 Applying a pull on the client

Pulled changes are applied in one transaction, with `applying = 1` and `PRAGMA defer_foreign_keys = ON`.
Parents are applied before children (the existing `RESTORE_ORDER`). For each change:
1. Skip it if the local `sync_meta` holds a version that is newer or equal (a pending local edit wins and will
   push).
2. Write the row with **`INSERT … ON CONFLICT(pk) DO UPDATE SET …`, never `INSERT OR REPLACE`**. `REPLACE`
   deletes the old row first, and with foreign keys on that cascade-deletes its children (payments, entries).
3. Ignore columns this schema version doesn't have. A tombstone becomes `DELETE`.
4. Save the incoming hlc/dev to `sync_meta`, then advance the clock and the pull cursor.

### 3.5 Records that every device generates: deterministic IDs

Records created automatically on each device must get the same ID everywhere, so two devices produce one record
instead of two (Phase 1 risk 3):

| Record | ID |
|---|---|
| Rent period (`rent_entries`, made by `syncTenantCharges` on every launch) | `re_<tenantId>_<periodStart>` |
| Its khata charge (`party_entries` with `source = 'rent'`) | `rc_<rentEntryId>` |
| EMI instalment (`saveLoan`) | `emi_<loanId>_<seq>` |
| `worker_month_settlements` | already keyed by `(worker_id, month)` |

If two devices both create the March rent charge, they write identical rows with the same ID, and last-writer-
wins is a no-op. Existing rows keep their old IDs, which is safe because a dataset only ever comes from one
device (§3.6).

`newId()` gets 10 random characters instead of 4, from an injectable secure random source. The format stays
compatible, but collisions between devices become negligible.

### 3.6 Joining an account (the only "merge" decision)

Two datasets are never merged; that would duplicate default categories and parties. When a device signs in:

| Cloud account | This device | Action |
|---|---|---|
| empty | has data | **Upload**: queue every row (today's `enqueueAll`) and push. |
| has data | empty (only seeded defaults, no entries) | **Download** silently. |
| has data | has data | Ask the user: "Use cloud data" (this device's data is first saved as a backup file, then replaced) or "Cancel". |

A "full download" is a pull from `since = 0` into a cleared database, the same path as restore.
`DELETE /v1/data` and "wipe the cloud on enable" are removed entirely.

Signing out stops sync; local data stays on Android and is wiped on web.

### 3.7 Settings

`settings` syncs per key with last-writer-wins. `theme` and `language` join `DEVICE_ONLY_SETTINGS`, so the web
can be in English while the phone is in Hindi. Side effect: backups stop carrying those two keys.

### 3.8 "Today"

Business rules use the **device's local date** (`todayISO()` in `lib/date`). The UTC `toISOString().slice(0,10)`
calls in `rentals/repo.ts` are replaced. Phone and browser in the same timezone then agree, and the server never
needs a date rule because it computes nothing.

### 3.9 Schema versions

- Each push sends `schema` (`PRAGMA user_version`). The server keeps `account.schema = max(seen)`.
- The server rejects pushes below `MIN_CLIENT_SCHEMA` with `426 upgrade_required`, and the app shows "Please
  update".
- New migrations stay additive (new nullable or defaulted columns); with `$set` merging and unknown-column
  skipping, old and new apps can coexist.

---

## 4. MongoDB design

Database names: `money_manager` (production) and `money_manager_dev`. During development, Phases 3–7 run
against a **local MongoDB container** (`deploy/compose.dev.yml`), so production Atlas is never touched.

### `accounts`
```js
{ _id: ObjectId, email: "lowercased", passwordHash: "argon2id…", emailVerifiedAt: Date|null,
  createdAt, schema: 5, seqNext: 0 /* last reserved */, seq: 0 /* last committed, visible to pull */, deletedAt: null }
index { email: 1 } unique
```

### `sessions`: one per signed-in device or browser
```js
{ _id, accountId, deviceId, platform: "android"|"web", deviceName,
  refreshHash: sha256(token), familyId, createdAt, lastUsedAt, expiresAt, revokedAt }
index { accountId: 1 }, { refreshHash: 1 } unique, TTL on expiresAt
```

### `records`: every synced row, all tables
```js
{ _id: "<accountId>:<table>:<rowId>", a: accountId, t: "transactions", id: "lq3k…",
  d: { …columns },            // the row; absent for tombstones
  del: false, hlc: 1734…, dev: "devA", seq: 1042, at: Date }
index { a: 1, seq: 1 } unique        -- pull
index { a: 1, t: 1, id: 1 } unique   -- push lookup
```

Why one collection instead of today's collection-per-table:
- Pull becomes a single indexed range scan over `seq`.
- No collections are created from client input (Phase 1 risk 6).
- Account deletion is one `deleteMany`.

The cost is slightly less convenient browsing in Atlas (filter by `t`).

**Push algorithm** (serialized per account):
1. Validate every change against the **schema manifest**: the allowed table names and columns, generated from
   `@mm/core` migrations. Unknown table → reject the batch. Unknown column → drop it.
2. Reserve a seq range: `accounts.findOneAndUpdate({_id}, {$inc: {seqNext: n}})`.
3. For each change: `updateOne({_id, $or: [{hlc: {$lt: h}}, {hlc: h, dev: {$lt: dev}}]}, {$set: {d.*…, hlc, dev, seq, del}}, {upsert: true})`.
   A duplicate-key error means a newer version is stored, so the change is reported as `rejected`.
4. Set `accounts.seq` to the highest committed seq. **Pull only returns `seq ≤ accounts.seq`**, so a reader
   never skips a seq that is reserved but not yet written.

Serialization uses an in-process per-account mutex, which is valid because the API runs as **one container
instance**. Scaling out later means replacing it with a Mongo lease document.

Tombstones are kept for 180 days, then purged. A device that hasn't synced in more than 180 days does a full
re-download.

Data in a format the app can't read is never written: rows are flat scalar maps, at most 16 KB each, at most 500
per push, and the request body is capped at 5 MB.

---

## 5. Authentication & accounts

**Credentials:** email + password. Passwords are hashed with argon2id (`@node-rs/argon2`). Allowed length is
8–128 characters, with no composition rules; an optional check against a common-password list.

**Tokens:**
- **Access token:** a JWT signed with HS256 using `JWT_SECRET`, valid 15 minutes, with claims
  `{ sub: accountId, sid: sessionId }`. Sent as `Authorization: Bearer`.
- **Refresh token:** 32 random bytes, valid 60 days, one per session. Only its hash is stored. It is **rotated
  on every refresh**, and reuse of an old token revokes the whole session family (signals theft).
- **Android:** the refresh token lives in `expo-secure-store`, the access token in memory only. This is a new
  native dependency, so a development build is needed (`eas build --profile development`).
- **Web:** the refresh token is an `HttpOnly; Secure; SameSite=Strict; Path=/api/auth` cookie, and the access
  token stays in memory. Because web and API share one origin (§1), there is **no CORS** and no token in
  `localStorage`. "Remember this device" off → session cookie and an in-memory database.

**Endpoints (all under `/api`):**

```
POST /auth/register        { email, password, deviceId, platform, deviceName }
POST /auth/login           same body → { accessToken, refreshToken (android) | Set-Cookie (web), account }
POST /auth/refresh         rotate
POST /auth/logout          revoke current session
POST /auth/verify-email    { token }          POST /auth/resend-verification
POST /auth/forgot-password { email }          POST /auth/reset-password { token, password } → revokes all sessions
GET  /me                   GET /sessions      DELETE /sessions/:id   (sign out another device)
POST /account/password     { current, next }  DELETE /account { password }  → deletes account + all records
GET  /health
```

**Abuse protection:**
- Per-IP and per-email rate limits on `/auth/*` (in-memory token buckets, valid with one instance).
- Forgot-password always returns 200, so it can't be used to discover accounts.
- Login takes about the same time whether or not the email exists.

**Email:** SMTP through `nodemailer`, so any provider works (Resend, Brevo, Gmail SMTP, SES). In development the
links are printed to the console. An "unverified" banner is shown; sync is not blocked. A password reset does
not need a confirmed email: the reset link itself proves the user owns the address, so completing a reset also
confirms the email (otherwise an unconfirmed user who forgot their password would be locked out).

**What goes away (Phase 4):** the 64-hex sync key, the recovery-code UI and the `/v1/*` endpoints (test-only,
so no migration is needed). Until sync v2 exists they keep running (`server/src/routes/legacySync.ts`,
`LEGACY_SYNC=0` turns them off), so current test builds don't lose sync in between. On update, an app that had cloud sync on turns it off, clears its outbox and shows
"Sign in to sync".

**Unchanged:** PIN/biometric app lock (device-only), local file backups, and fully offline use without an
account.

---

## 6. Web specifics

- Next.js App Router. Data pages are client components backed by the worker database. Server components are
  used only for the shell and the auth pages.
- Each account gets its own database file in OPFS (`mm-<accountId>.sqlite3`). Logout deletes it, along with any
  cached state.
- A strict CSP, `X-Frame-Options DENY`, and no third-party scripts (financial data sits in the page).
- Browsers without OPFS fall back to an in-memory database plus a full pull on each load.
- **Photos:** the web shows "Photo saved on phone" for now. Cloud photo storage (S3-compatible bucket or GridFS)
  is a separate later decision, because Atlas storage and cost are affected.

---

## 7. Deployment shape (detailed in Phases 5 and 8)

`deploy/docker-compose.yml` defines three services:
- `caddy` (automatic HTTPS, `/api/*` → api, everything else → web)
- `api` (Node 24 alpine, non-root, `/health` healthcheck)
- `web` (Next.js `output: 'standalone'`)

All of them use `restart: unless-stopped`. MongoDB stays on Atlas, with network access limited to the VPS IP.
Secrets (`MONGODB_URI`, `JWT_SECRET`, `SMTP_*`) live in `/opt/money-manager/.env` (mode 600, never in git).
`app.json` drops `usesCleartextTraffic`, and `EXPO_PUBLIC_API_URL=https://<domain>/api`.

---

## 8. Implementation order and impact

| Phase | Changes | Impact on current Android users |
|---|---|---|
| 3 Auth | TS server rewrite, accounts and sessions, email; app sign-in screen and secure-store | Old recovery-code sync stops (test-only) |
| 4 Sync v2 | Core package extraction, migration 006, HLC triggers, push/pull, deterministic IDs, local-date fix | Local data untouched; migration 006 only adds tables |
| 5 Docker | Dockerfiles, compose (dev with local Mongo, prod with Caddy) | none |
| 6 Web | Next.js app on `@mm/core` and sqlite-wasm | none |
| 7 Testing | Multi-client tests: 2 in-memory clients + API against a test Mongo; conflict table from §3.3; old-schema client | none |
| 8 Deploy | VPS, DNS, TLS, Atlas IP allowlist, backups (`mongodump` cron) | the app points at HTTPS |

Proposed reordering: do the **core extraction (part of Phase 4) first**. Auth, the web and the tests all depend
on it, and it is a pure refactor checked by the existing 131 tests.

## 9. Open items (non-blocking)

- A domain name for the deployment (needed in Phase 8).
- An SMTP provider choice (needed in Phase 3; the console is used in development).
- Cloud photo storage: in or out of v1.

---

## 10. Phase 3 status: authentication (implemented)

| Part | Where |
|---|---|
| API (Hono 5, TypeScript run directly by Node 24, MongoDB 7 driver) | `server/src/` with `app.ts` (routes), `routes/auth.ts`, `routes/account.ts`, `auth/*` (argon2id, JWT, rotating refresh sessions, email links), `lib/rateLimit.ts`, `lib/mail.ts` |
| API tests (11, real MongoDB) | `server/src/app.test.ts` |
| Web (Next.js 16.5 App Router) | `web/src/app/`: `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/account`; client in `web/src/lib/api.ts` |
| Android | `src/features/account/` (API client, SecureStore, screens); Settings → Account; `deviceId` added to device-only settings |

Refresh token format: `<sessionId>.<secret>` (only `sha256(secret)` is stored). Rotation with reuse detection
(30 s race window). Access JWT valid 15 min, checked against the live session on every request.

### Running locally

```bash
# 1. A development MongoDB (never production): e.g. `mongod --dbpath ./.mongo --port 27017`
# 2. API
cd server && cp .env.example .env    # set JWT_SECRET (openssl rand -base64 48)
npm install && npm run dev            # http://localhost:4000, emails print to this console
MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm test
# 3. Web: proxies /api to API_ORIGIN (default http://localhost:4000)
cd web && npm install && npm run dev  # http://localhost:3000 (= APP_URL in server/.env)
# 4. Android: in the root .env set EXPO_PUBLIC_API_URL=http://<your LAN IP>:4000
#    expo-secure-store is a native module, so rebuild the dev client: npx expo run:android
```

## 11. Phase 4 status: shared core + sync v2 (implemented)

**Shared business logic.** Schema, migrations, `v_ledger`, all repositories, pure logic, i18n and the
sync engine moved (with `git mv`, history kept) to `packages/core/src/`, imported as `@mm/core/...`
(tsconfig `paths`; Metro, Jest and Node all resolve it, no workspace tooling needed). Core reaches the
database only through `db/adapter.ts` (`Db` interface + `setDbProvider`): the app provides expo-sqlite
(`src/db/client.ts`), tests and the server provide `node:sqlite` (`test/sqliteAdapter.ts`), and the web
will provide SQLite WASM. Core uses explicit `.ts` relative imports and `dayjs/…/x.js` subpaths so
Node can run it directly; this is why the server needs no copy of anything.

| Part | Where |
|---|---|
| Change capture (HLC triggers, outbox, device-only settings excluded) | `packages/core/src/sync/local.ts` |
| Apply rules (LWW on `(hlc, dev)`, upsert never REPLACE, FK repair, UNIQUE resolution) | `local.ts` `applyChanges`, `repairForeignKeys` |
| Engine: sync round, link plan, upload / download / replace cloud | `packages/core/src/sync/engine.ts` |
| Wire types, limits | `packages/core/src/sync/protocol.ts` |
| Deterministic ids for generated rows | `rentals/repo.ts` (`re_<tenant>_<period>`, `rc_<entry>`), `emi/repo.ts` (`emi_<loan>_<n>`) |
| API: `POST /api/sync/push`, `GET /api/sync/pull`, `GET /api/sync/status`, `POST /api/sync/reset` | `server/src/routes/sync.ts` |
| Accepted tables/columns: built at startup from the same migrations | `server/src/schema.ts` |
| Android: transport, scheduler, status store, link dialog | `src/features/sync/` |

Changes from the design worth knowing:
- The recovery-code cloud backup and the `/v1` API are removed (`cloudSync.ts`, `legacySync.ts`,
  `LEGACY_SYNC`). Test data in the old per-table Mongo collections is no longer read; drop those
  collections by hand from the **development** database when convenient.
- Sign-out keeps this phone's link, so changes made while signed out are sent when the *same* account
  signs in again; they are never sent to another account. Deleting the account unlinks the phone.
- Server push validation drops unknown columns, refuses unknown tables, ids that do not match the row's
  primary key, non-scalar values, clocks more than 7 days ahead, rows over 16 KB, more than 500 changes.
  App schema < 5 → `426 upgrade_required`; newer than the server's → `503 server_update_required` (the
  changes stay queued on the phone until the server is updated).
- Pushes of one account are serialized by an in-process lock (`lib/mutex.ts`). **The API must run as a
  single instance** (fine for one VPS); scaling out needs a Mongo-based lock instead.
- Photos still stay on the device (open item in §9).

Tests: 139 Jest tests (16 new sync tests: triggers, cascades, LWW, FK repair, UNIQUE clash, upgrade from the first sync,
deterministic rent ids); server 19 node:test tests against a real MongoDB (9 new sync tests with two
real device databases: upload/download, offline conflict, account isolation, replace cloud, duplicate
rent period, 1 200-row paging, validation, concurrent pushes).
