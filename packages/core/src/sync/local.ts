import type { Db, SqlValue } from '../db/adapter.ts';
import { DEVICE_ONLY_SETTINGS, orderTables } from '../features/settings/logic.ts';
import type { Change, Row } from './protocol.ts';

/**
 * Sync v2, device side (docs/architecture.md §3).
 *
 * Every insert / update / delete in a data table is captured by SQLite triggers, so no repository has to
 * remember to "mark dirty". A trigger stamps the row with a hybrid logical clock value (`sync_meta`) and
 * queues it in `sync_outbox`. Pulled changes are applied with last-writer-wins per row: the higher
 * (hlc, device) wins on every device and on the server.
 *
 * These tables are internal: never backed up, never synced, and outside PRAGMA user_version, so
 * backup files and the schema version are unaffected.
 */

export const OUTBOX = 'sync_outbox';
export const META = 'sync_meta';
export const CLOCK = 'sync_clock';
export const STATE = 'sync_state';
const INTERNAL = new Set([OUTBOX, META, CLOCK, STATE]);

export function isInternalTable(name: string): boolean {
  return INTERNAL.has(name) || name.startsWith('sqlite_');
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
/** Current time in ms, computed by SQLite itself (inside triggers there is no JS). */
const NOW_MS = `CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)`;

/* ---------- schema helpers ---------- */

interface ColInfo { name: string; pk: number; notnull: number }

async function tableInfo(db: Pick<Db, 'getAllAsync'>, table: string): Promise<ColInfo[]> {
  return db.getAllAsync<ColInfo>(`PRAGMA table_info("${table}")`);
}

/** SQL expression for a row's id: the primary key, or "a|b" for a two-column key. */
export async function rowIdExpr(db: Pick<Db, 'getAllAsync'>, table: string, prefix = ''): Promise<string | null> {
  const cols = (await tableInfo(db, table)).filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk);
  if (!cols.length) return null;
  return cols.map((c) => `CAST(${prefix}"${c.name}" AS TEXT)`).join(` || '|' || `);
}

export async function syncedTables(db: Pick<Db, 'getAllAsync'>): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
  return rows.map((r) => r.name).filter((n) => !isInternalTable(n));
}

const deviceOnlyList = () => DEVICE_ONLY_SETTINGS.map(q).join(', ');

/* ---------- state ---------- */

export async function getState(db: Pick<Db, 'getFirstAsync'>, key: string): Promise<string | null> {
  return (await db.getFirstAsync<{ value: string }>(`SELECT value FROM ${STATE} WHERE key = ?`, key))?.value ?? null;
}

export async function setState(db: Pick<Db, 'runAsync'>, key: string, value: string | null): Promise<void> {
  if (value === null) await db.runAsync(`DELETE FROM ${STATE} WHERE key = ?`, key);
  else await db.runAsync(`INSERT INTO ${STATE} (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
}

export async function clockValue(db: Pick<Db, 'getFirstAsync'>): Promise<number> {
  return (await db.getFirstAsync<{ hlc: number }>(`SELECT hlc FROM ${CLOCK} WHERE id = 1`))?.hlc ?? 0;
}

/** Moves the clock forward past a value seen from elsewhere, so the next local edit orders after it. */
export async function advanceClock(db: Pick<Db, 'runAsync'>, seen: number): Promise<void> {
  await db.runAsync(`UPDATE ${CLOCK} SET hlc = MAX(hlc, ?) WHERE id = 1`, seen);
}

/* ---------- triggers ---------- */

/**
 * Creates the internal tables and (re)builds the triggers. Runs every time the database opens, so tables
 * added by future migrations and changes to the device-only settings list are picked up automatically.
 */
export async function installSyncTriggers(db: Db): Promise<void> {
  const sql: string[] = [
    `CREATE TABLE IF NOT EXISTS ${OUTBOX} (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, row_id TEXT NOT NULL, UNIQUE (tbl, row_id) ON CONFLICT REPLACE);`,
    `CREATE TABLE IF NOT EXISTS ${META} (tbl TEXT NOT NULL, row_id TEXT NOT NULL, hlc INTEGER NOT NULL, dev TEXT NOT NULL, PRIMARY KEY (tbl, row_id)) WITHOUT ROWID;`,
    `CREATE TABLE IF NOT EXISTS ${CLOCK} (id INTEGER PRIMARY KEY CHECK (id = 1), hlc INTEGER NOT NULL);`,
    `INSERT OR IGNORE INTO ${CLOCK} (id, hlc) VALUES (1, 0);`,
    `CREATE TABLE IF NOT EXISTS ${STATE} (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
  ];
  // Only while linked to an account, and never while pulled changes are being applied.
  const on = `(SELECT value FROM ${STATE} WHERE key = 'enabled') = '1' AND COALESCE((SELECT value FROM ${STATE} WHERE key = 'applying'), '0') = '0'`;
  const dev = `COALESCE((SELECT value FROM ${STATE} WHERE key = 'device'), 'unknown')`;
  for (const t of await syncedTables(db)) {
    const idNew = await rowIdExpr(db, t, 'NEW.');
    const idOld = await rowIdExpr(db, t, 'OLD.');
    for (const op of ['ins', 'upd', 'del']) sql.push(`DROP TRIGGER IF EXISTS "sync_${t}_${op}";`);
    if (!idNew || !idOld) continue;
    const when = (ref: 'NEW' | 'OLD') => (t === 'settings' ? `${on} AND ${ref}.key NOT IN (${deviceOnlyList()})` : on);
    const stamp = (id: string) =>
      `UPDATE ${CLOCK} SET hlc = MAX(hlc + 1, ${NOW_MS}) WHERE id = 1; ` +
      `INSERT INTO ${META} (tbl, row_id, hlc, dev) VALUES (${q(t)}, ${id}, (SELECT hlc FROM ${CLOCK} WHERE id = 1), ${dev}) ` +
      `ON CONFLICT(tbl, row_id) DO UPDATE SET hlc = excluded.hlc, dev = excluded.dev; ` +
      `INSERT INTO ${OUTBOX} (tbl, row_id) VALUES (${q(t)}, ${id});`;
    sql.push(
      `CREATE TRIGGER "sync_${t}_ins" AFTER INSERT ON "${t}" WHEN ${when('NEW')} BEGIN ${stamp(idNew)} END;`,
      // Both ids: if the key itself changed, the old row must be deleted everywhere too.
      `CREATE TRIGGER "sync_${t}_upd" AFTER UPDATE ON "${t}" WHEN ${when('NEW')} BEGIN ${stamp(idOld)} ${stamp(idNew)} END;`,
      `CREATE TRIGGER "sync_${t}_del" AFTER DELETE ON "${t}" WHEN ${when('OLD')} BEGIN ${stamp(idOld)} END;`,
    );
  }
  await db.execAsync(sql.join('\n'));
  // Changes queued by the first (recovery-code) sync are meaningless now.
  if ((await getState(db, 'enabled')) !== '1') await db.execAsync(`DELETE FROM ${OUTBOX}`);
}

/* ---------- outbox ---------- */

/** Stamps and queues every row of every table (first upload into an empty cloud account). */
export async function enqueueAll(db: Db): Promise<void> {
  const dev = (await getState(db, 'device')) ?? 'unknown';
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync(`DELETE FROM ${OUTBOX}`);
    await txn.execAsync(`UPDATE ${CLOCK} SET hlc = MAX(hlc + 1, ${NOW_MS}) WHERE id = 1`);
    const hlc = await clockValue(txn);
    for (const t of await syncedTables(txn)) {
      const id = await rowIdExpr(txn, t);
      if (!id) continue;
      const where = t === 'settings' ? ` WHERE key NOT IN (${deviceOnlyList()})` : ' WHERE 1';
      await txn.runAsync(
        `INSERT INTO ${META} (tbl, row_id, hlc, dev) SELECT ${q(t)}, ${id}, ?, ? FROM "${t}"${where} ` +
        `ON CONFLICT(tbl, row_id) DO UPDATE SET hlc = excluded.hlc, dev = excluded.dev`, hlc, dev);
      await txn.execAsync(`INSERT INTO ${OUTBOX} (tbl, row_id) SELECT ${q(t)}, ${id} FROM "${t}"${where}`);
    }
  });
}

export async function pendingCount(db: Pick<Db, 'getFirstAsync'>): Promise<number> {
  return (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${OUTBOX}`))?.n ?? 0;
}

/** The oldest queued changes with each row's current values (null = deleted) and its version. */
export async function readOutbox(db: Db, limit = 300): Promise<{ seqs: number[]; changes: Change[] }> {
  const items = await db.getAllAsync<{ seq: number; tbl: string; row_id: string; hlc: number | null; dev: string | null }>(
    `SELECT o.seq, o.tbl, o.row_id, m.hlc, m.dev FROM ${OUTBOX} o LEFT JOIN ${META} m ON m.tbl = o.tbl AND m.row_id = o.row_id ORDER BY o.seq LIMIT ?`, limit);
  const byTable = new Map<string, string[]>();
  for (const it of items) byTable.set(it.tbl, [...(byTable.get(it.tbl) ?? []), it.row_id]);
  const current = new Map<string, Row>();
  const existing = new Set(await syncedTables(db));
  for (const [t, ids] of byTable) {
    const id = existing.has(t) ? await rowIdExpr(db, t) : null;
    if (!id) continue;
    const rows = await db.getAllAsync<Row & { __id: string }>(
      `SELECT *, ${id} AS __id FROM "${t}" WHERE ${id} IN (${ids.map(() => '?').join(', ')})`, ...ids);
    for (const { __id, ...row } of rows) current.set(`${t}\u0000${__id}`, row);
  }
  const fallbackHlc = await clockValue(db);
  const fallbackDev = (await getState(db, 'device')) ?? 'unknown';
  return {
    seqs: items.map((i) => i.seq),
    changes: items.map((i) => ({
      t: i.tbl, id: i.row_id, hlc: i.hlc ?? fallbackHlc, dev: i.dev ?? fallbackDev,
      row: current.get(`${i.tbl}\u0000${i.row_id}`) ?? null,
    })),
  };
}

/** Removes sent changes. A row edited again while sending got a new seq and stays queued. */
export async function clearOutbox(db: Pick<Db, 'execAsync' | 'runAsync'>, seqs?: number[]): Promise<void> {
  if (!seqs) { await db.execAsync(`DELETE FROM ${OUTBOX}`); return; }
  for (let i = 0; i < seqs.length; i += 500) {
    const part = seqs.slice(i, i + 500);
    await db.runAsync(`DELETE FROM ${OUTBOX} WHERE seq IN (${part.map(() => '?').join(', ')})`, ...part);
  }
}

/* ---------- applying pulled changes ---------- */

/** True if version a should replace version b (last writer wins; device id breaks ties). */
export function isNewer(a: { hlc: number; dev: string }, b: { hlc: number; dev: string }): boolean {
  return a.hlc > b.hlc || (a.hlc === b.hlc && a.dev > b.dev);
}

interface TableShape { cols: Set<string>; pk: string[]; idExpr: string }

async function shapes(db: Db): Promise<Map<string, TableShape>> {
  const out = new Map<string, TableShape>();
  for (const t of await syncedTables(db)) {
    const info = await tableInfo(db, t);
    const pk = info.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
    const idExpr = await rowIdExpr(db, t);
    if (pk.length && idExpr) out.set(t, { cols: new Set(info.map((c) => c.name)), pk, idExpr });
  }
  return out;
}

const UNIQUE_FAIL = /UNIQUE constraint failed: ([\w., ]+)/;

/**
 * Writes one row with an upsert. Never `INSERT OR REPLACE`: REPLACE deletes the old row first, which with
 * foreign keys on would cascade-delete its children (payments, khata entries).
 */
async function upsert(db: Db, t: string, shape: TableShape, row: Row): Promise<void> {
  const keys = Object.keys(row).filter((k) => shape.cols.has(k));
  const rest = keys.filter((k) => !shape.pk.includes(k));
  const sql = `INSERT INTO "${t}" (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')}) ` +
    `ON CONFLICT (${shape.pk.map((k) => `"${k}"`).join(', ')}) DO ${rest.length ? `UPDATE SET ${rest.map((k) => `"${k}" = excluded."${k}"`).join(', ')}` : 'NOTHING'}`;
  await db.runAsync(sql, ...keys.map((k) => row[k] ?? null));
}

export interface ApplyResult { applied: number; skipped: number; tables: string[] }

/**
 * Applies pulled changes in one transaction. Parents are written before children and deletes run
 * children-first; foreign keys are checked at commit, after `repairForeignKeys` has fixed any row left
 * pointing at a parent that another device deleted.
 */
export async function applyChanges(db: Db, changes: readonly Change[]): Promise<ApplyResult> {
  if (!changes.length) return { applied: 0, skipped: 0, tables: [] };
  const shape = await shapes(db);
  const order = orderTables([...shape.keys()]);
  const rank = (t: string) => order.indexOf(t);
  const known = changes.filter((c) => shape.has(c.t));
  const upserts = known.filter((c) => c.row).sort((a, b) => rank(a.t) - rank(b.t));
  const deletes = known.filter((c) => !c.row).sort((a, b) => rank(b.t) - rank(a.t));
  let applied = 0;
  const tables = new Set<string>();
  let maxHlc = 0;

  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync('PRAGMA defer_foreign_keys = ON');
    await setState(txn, 'applying', '1');
    for (const ch of [...upserts, ...deletes]) {
      maxHlc = Math.max(maxHlc, ch.hlc);
      const local = await txn.getFirstAsync<{ hlc: number; dev: string }>(`SELECT hlc, dev FROM ${META} WHERE tbl = ? AND row_id = ?`, ch.t, ch.id);
      if (local && !isNewer(ch, local)) continue;
      const s = shape.get(ch.t)!;
      if (ch.row) {
        if (!s.pk.every((k) => ch.row![k] !== undefined && ch.row![k] !== null)) continue;
        try {
          await upsert(txn, ch.t, s, ch.row);
        } catch (e) {
          // Another row already holds a unique value (e.g. the same rent period under another id): the incoming
          // row wins and the local duplicate is deleted everywhere (it is stamped like a normal delete).
          const m = UNIQUE_FAIL.exec(String((e as Error)?.message ?? e));
          const cols = m?.[1]!.split(',').map((x) => x.trim().split('.')).filter(([tb]) => tb === ch.t).map(([, c]) => c!) ?? [];
          if (!cols.length) throw e;
          await setState(txn, 'applying', '0');
          await txn.runAsync(`DELETE FROM "${ch.t}" WHERE ${cols.map((c) => `"${c}" IS ?`).join(' AND ')} AND ${s.idExpr} <> ?`,
            ...cols.map((c) => (ch.row![c] ?? null) as SqlValue), ch.id);
          await setState(txn, 'applying', '1');
          await upsert(txn, ch.t, s, ch.row);
        }
      } else {
        await txn.runAsync(`DELETE FROM "${ch.t}" WHERE ${s.idExpr} = ?`, ch.id);
      }
      await txn.runAsync(`INSERT INTO ${META} (tbl, row_id, hlc, dev) VALUES (?, ?, ?, ?) ON CONFLICT(tbl, row_id) DO UPDATE SET hlc = excluded.hlc, dev = excluded.dev`,
        ch.t, ch.id, ch.hlc, ch.dev);
      applied++;
      tables.add(ch.t);
    }
    await advanceClock(txn, maxHlc);
    await setState(txn, 'applying', '0');
    // Repairs are normal local edits: the triggers stamp and queue them, so other devices get them too.
    for (const t of await repairForeignKeys(txn)) tables.add(t);
  });
  return { applied, skipped: changes.length - applied, tables: [...tables] };
}

/**
 * Fixes rows whose parent no longer exists (deleted on another device while this one added a child).
 * Child rows of ON DELETE CASCADE links, or with a required link, are deleted, as the delete would have
 * done locally; an optional link (e.g. a transaction's category) is cleared instead, so no money entry is lost.
 */
export async function repairForeignKeys(db: Db): Promise<string[]> {
  const touched = new Set<string>();
  for (let round = 0; round < 10; round++) {
    const bad = await db.getAllAsync<{ table: string; rowid: number; parent: string; fkid: number }>('PRAGMA foreign_key_check');
    if (!bad.length) break;
    for (const v of bad) {
      const fks = (await db.getAllAsync<{ id: number; from: string; on_delete: string }>(`PRAGMA foreign_key_list("${v.table}")`)).filter((f) => f.id === v.fkid);
      const info = await tableInfo(db, v.table);
      const required = fks.some((f) => info.find((c) => c.name === f.from)?.notnull);
      if (!fks.length || required || fks.some((f) => f.on_delete === 'CASCADE')) {
        await db.runAsync(`DELETE FROM "${v.table}" WHERE rowid = ?`, v.rowid);
      } else {
        await db.runAsync(`UPDATE "${v.table}" SET ${fks.map((f) => `"${f.from}" = NULL`).join(', ')} WHERE rowid = ?`, v.rowid);
      }
      touched.add(v.table);
    }
  }
  return [...touched];
}

/* ---------- whole-database helpers for linking ---------- */

/** True if this device holds anything the user entered (seeded default categories and settings don't count). */
export async function hasUserData(db: Db): Promise<boolean> {
  for (const t of await syncedTables(db)) {
    if (t === 'settings') continue;
    const where = t === 'categories' ? ' WHERE is_default = 0' : '';
    const n = (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM "${t}"${where}`))?.n ?? 0;
    if (n > 0) return true;
  }
  return false;
}

/**
 * Empties every data table (this device's own settings stay) and forgets all sync bookkeeping, before
 * downloading an account's data. Only call while sync is off, so nothing is queued as a deletion.
 */
export async function clearLocalData(db: Db): Promise<void> {
  if ((await getState(db, 'enabled')) === '1') throw new Error('clearLocalData while sync is on would delete the cloud copy');
  const order = orderTables(await syncedTables(db));
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync('PRAGMA defer_foreign_keys = ON');
    for (const t of [...order].reverse()) {
      if (t === 'settings') await txn.runAsync(`DELETE FROM settings WHERE key NOT IN (${DEVICE_ONLY_SETTINGS.map(() => '?').join(', ')})`, ...DEVICE_ONLY_SETTINGS);
      else await txn.runAsync(`DELETE FROM "${t}"`);
    }
    await txn.execAsync(`DELETE FROM ${META}; DELETE FROM ${OUTBOX};`);
  });
}
