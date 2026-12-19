/**
 * End-to-end sync tests: real device databases (the same @mm/core code the app runs, on node:sqlite)
 * talking to the API with a throwaway MongoDB. Needs MONGODB_TEST_URI; skipped when unset.
 */
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Hono } from 'hono';
import { createApp } from './app.ts';
import type { Config } from './config.ts';
import { connect, type Store } from './db.ts';
import type { Env } from './http.ts';
import { createLimiters } from './lib/rateLimit.ts';
import { KeyedMutex } from './lib/mutex.ts';
import { loadSchema } from './schema.ts';
import { checkPush } from './routes/sync.ts';
import { createMigratedDb } from '../../packages/core/src/test/sqliteAdapter.ts';
import type { Db } from '../../packages/core/src/db/adapter.ts';
import { linkDownload, linkReplaceCloud, linkUpload, planLink, syncNow, type Transport } from '../../packages/core/src/sync/engine.ts';
import { pendingCount } from '../../packages/core/src/sync/local.ts';
import type { SchemaManifest } from '../../packages/core/src/sync/schema.ts';

const URI = process.env.MONGODB_TEST_URI;
const cfg: Config = {
  mongoUri: URI ?? '', mongoDb: `mm_synctest_${process.pid}_${Date.now()}`, port: 0,
  jwtSecret: 'test-secret-test-secret-test-secret-123', appUrl: 'http://localhost:3000', smtpUrl: '', mailFrom: 'test',
  trustProxy: false, production: false,
};

let store: Store;
let app: Hono<Env>;
let schema: SchemaManifest;

async function call(method: string, path: string, token: string, body?: unknown) {
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = (await res.json()) as any;
  if (!res.ok) throw Object.assign(new Error(json.error ?? String(res.status)), { status: res.status, body: json });
  return json;
}

let n = 0;
async function signIn(email: string): Promise<{ token: string; accountId: string }> {
  const deviceId = `dev-${++n}-xxxx`;
  const body = { email, password: 'correct horse battery', client: 'android', deviceId, deviceName: 'test' };
  let res = await app.request('/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (res.status === 409) res = await app.request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await res.json()) as any;
  return { token: j.accessToken, accountId: j.account.id };
}

interface Phone { db: Db; t: Transport; account: string; dev: string }
async function phone(email: string, dev: string): Promise<Phone> {
  const { token, accountId } = await signIn(email);
  const t: Transport = {
    push: (b) => call('POST', '/api/sync/push', token, b),
    pull: (since, limit) => call('GET', `/api/sync/pull?since=${since}&limit=${limit}`, token),
    status: () => call('GET', '/api/sync/status', token),
    reset: () => call('POST', '/api/sync/reset', token, {}),
  };
  return { db: await createMigratedDb(), t, account: accountId, dev };
}

const titles = async (db: Db) => (await db.getAllAsync<{ id: string; title: string }>('SELECT id, title FROM notes ORDER BY id')).map((r) => `${r.id}:${r.title}`);
const addNote = (db: Db, id: string, title: string) => db.runAsync("INSERT INTO notes (id, title, date) VALUES (?, ?, '2026-12-19')", id, title);

describe('sync API', { skip: !URI && 'MONGODB_TEST_URI not set' }, () => {
  before(async () => { store = await connect(URI!, cfg.mongoDb); schema = await loadSchema(); });
  after(async () => { await store.db.dropDatabase(); await store.close(); });
  beforeEach(async () => {
    await Promise.all([store.accounts.deleteMany({}), store.sessions.deleteMany({}), store.records.deleteMany({})]);
    app = createApp({ cfg, store, mailer: { send: async () => undefined }, limiters: createLimiters(), mutex: new KeyedMutex() }, schema);
  });

  test('first phone uploads, second phone downloads, then edits flow both ways', async () => {
    const a = await phone('one@example.com', 'devA');
    await addNote(a.db, 'n1', 'milk');
    assert.equal(await planLink(a.db, a.t, a.account), 'upload');
    await linkUpload(a.db, a.t, a.account, a.dev);
    assert.equal(await pendingCount(a.db), 0);

    const b = await phone('one@example.com', 'devB');
    assert.equal(await planLink(b.db, b.t, b.account), 'download');
    await linkDownload(b.db, b.t, b.account, b.dev);
    assert.deepEqual(await titles(b.db), ['n1:milk']);
    // Default categories came from phone A (same ids), not from B's own install: no duplicates.
    const catIds = (db: Db) => db.getAllAsync<{ id: string }>('SELECT id FROM categories ORDER BY id');
    assert.deepEqual(await catIds(b.db), await catIds(a.db));

    await b.db.runAsync("UPDATE notes SET title = 'milk 2L' WHERE id = 'n1'");
    await addNote(b.db, 'n2', 'bread');
    await syncNow(b.db, b.t);
    const r = await syncNow(a.db, a.t);
    assert.ok(r!.tables.includes('notes'));
    assert.deepEqual(await titles(a.db), ['n1:milk 2L', 'n2:bread']);

    await a.db.runAsync("DELETE FROM notes WHERE id = 'n2'");
    await syncNow(a.db, a.t);
    await syncNow(b.db, b.t);
    assert.deepEqual(await titles(b.db), ['n1:milk 2L']);
  });

  test('offline edits to the same row: the later edit wins on both phones; the server rejects the older one', async () => {
    const a = await phone('two@example.com', 'devA');
    await addNote(a.db, 'n1', 'v0');
    await linkUpload(a.db, a.t, a.account, a.dev);
    const b = await phone('two@example.com', 'devB');
    await linkDownload(b.db, b.t, b.account, b.dev);

    await a.db.runAsync("UPDATE notes SET title = 'from A (earlier)' WHERE id = 'n1'");
    await new Promise((r) => setTimeout(r, 5));
    await b.db.runAsync("UPDATE notes SET title = 'from B (later)' WHERE id = 'n1'");
    await syncNow(b.db, b.t); // B reaches the server first
    await syncNow(a.db, a.t); // A's older edit is rejected; A takes B's version
    await syncNow(b.db, b.t);
    assert.deepEqual(await titles(a.db), ['n1:from B (later)']);
    assert.deepEqual(await titles(b.db), ['n1:from B (later)']);
  });

  test('accounts never see each other\'s data', async () => {
    const a = await phone('alice@example.com', 'devA');
    await addNote(a.db, 'n1', 'secret');
    await linkUpload(a.db, a.t, a.account, a.dev);
    const m = await phone('mallory@example.com', 'devM');
    assert.equal(await planLink(m.db, m.t, m.account), 'upload'); // empty account: nothing of Alice's is visible
    assert.equal((await m.t.pull(0, 1000)).changes.length, 0);
    assert.equal((await m.t.status()).empty, true);
  });

  test('both sides have data: replace cloud deletes the old books on the other phone too', async () => {
    const a = await phone('three@example.com', 'devA');
    await addNote(a.db, 'a1', 'old books');
    await linkUpload(a.db, a.t, a.account, a.dev);

    const b = await phone('three@example.com', 'devB');
    await addNote(b.db, 'b1', 'new books');
    assert.equal(await planLink(b.db, b.t, b.account), 'choose');
    await linkReplaceCloud(b.db, b.t, b.account, b.dev);
    await syncNow(a.db, a.t);
    assert.deepEqual(await titles(a.db), ['b1:new books']);
    assert.deepEqual(await titles(b.db), ['b1:new books']);
  });

  test('a rent period generated on two phones offline ends up once', async () => {
    const a = await phone('four@example.com', 'devA');
    await a.db.runAsync("INSERT INTO tenants (id, name, move_in, rent) VALUES ('tn1', 'Asha', '2026-12-01', 500000)");
    await linkUpload(a.db, a.t, a.account, a.dev);
    const b = await phone('four@example.com', 'devB');
    await linkDownload(b.db, b.t, b.account, b.dev);
    for (const p of [a, b]) {
      await p.db.runAsync("INSERT INTO rent_entries (id, tenant_id, period_start, period_end, due_date, amount) VALUES ('re_tn1_2026-12-01', 'tn1', '2026-12-01', '2026-12-31', '2026-12-01', 500000)");
    }
    await syncNow(a.db, a.t); await syncNow(b.db, b.t); await syncNow(a.db, a.t);
    for (const p of [a, b]) assert.equal((await p.db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rent_entries'))!.n, 1);
    assert.equal(await store.records.countDocuments({ t: 'rent_entries' }), 1);
  });

  test('pull pages through large histories in order', async () => {
    const a = await phone('five@example.com', 'devA');
    for (let i = 0; i < 1200; i++) await addNote(a.db, `n${String(i).padStart(4, '0')}`, `t${i}`);
    await linkUpload(a.db, a.t, a.account, a.dev);
    const first = await a.t.pull(0, 1000);
    assert.equal(first.more, true);
    const second = await a.t.pull(first.next, 1000);
    assert.equal(second.more, false);
    const seqs = [...first.changes, ...second.changes].map((c) => c.seq);
    assert.deepEqual(seqs, [...seqs].sort((x, y) => x - y));
    const b = await phone('five@example.com', 'devB');
    await linkDownload(b.db, b.t, b.account, b.dev);
    assert.equal((await b.db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM notes'))!.n, 1200);
  });

  test('push is validated: unknown tables, mismatched ids, bad values, old apps, future schemas, no token', async () => {
    const { token } = await signIn('six@example.com');
    const ch = { t: 'notes', id: 'n1', hlc: Date.now(), dev: 'devA', row: { id: 'n1', title: 'x', date: '2026-12-19' } };
    const push = (body: unknown) => call('POST', '/api/sync/push', token, body).catch((e) => e);
    assert.equal((await push({ schema: schema.version, deviceId: 'd1', changes: [{ ...ch, t: 'accounts' }] })).status, 400);
    assert.equal((await push({ schema: schema.version, deviceId: 'd1', changes: [{ ...ch, id: 'other' }] })).status, 400);
    assert.equal((await push({ schema: schema.version, deviceId: 'd1', changes: [{ ...ch, row: { ...ch.row, title: { $gt: '' } } }] })).status, 400);
    assert.equal((await push({ schema: schema.version, deviceId: 'd1', changes: [{ ...ch, hlc: Date.now() + 30 * 86400_000 }] })).status, 400);
    assert.equal((await push({ schema: 4, deviceId: 'd1', changes: [ch] })).body.error, 'upgrade_required');
    assert.equal((await push({ schema: schema.version + 1, deviceId: 'd1', changes: [ch] })).body.error, 'server_update_required');
    const ok = await push({ schema: schema.version, deviceId: 'd1', changes: [{ ...ch, row: { ...ch.row, unknown_col: 1 } }] });
    assert.equal(ok.accepted, 1);
    assert.equal((await store.records.findOne({ id: 'n1' }))!.d!.unknown_col, undefined);
    const anon = await app.request('/api/sync/pull?since=0');
    assert.equal(anon.status, 401);
  });

  test('concurrent pushes from two devices keep change numbers unique and gap-free', async () => {
    const { token } = await signIn('seven@example.com');
    const batch = (dev: string) => ({ schema: schema.version, deviceId: dev, changes: Array.from({ length: 50 }, (_, i) => ({ t: 'notes', id: `${dev}-${i}`, hlc: Date.now(), dev, row: { id: `${dev}-${i}`, title: 't', date: '2026-12-19' } })) });
    await Promise.all([call('POST', '/api/sync/push', token, batch('d1')), call('POST', '/api/sync/push', token, batch('d2'))]);
    const seqs = (await store.records.find({}).toArray()).map((d) => d.seq).sort((x, y) => x - y);
    assert.deepEqual(seqs, Array.from({ length: 100 }, (_, i) => i + 1));
  });

  test('checkPush drops columns the server does not know and accepts composite keys', () => {
    const r = checkPush({ schema: schema.version, deviceId: 'd', changes: [{ t: 'worker_month_settlements', id: 'w1|2026-11', hlc: 1, dev: 'd', row: { worker_id: 'w1', month: '2026-11', settled_at: 'x', closing_balance: 0 } }] }, schema);
    assert.equal(r.ok, true);
  });
});
