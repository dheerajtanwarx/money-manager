import { createMigratedDb, createTestDb, type TestDb } from '../../test/sqliteAdapter.ts';
import { migrate } from '../../db/migrate.ts';
import {
  applyChanges, clearLocalData, installSyncTriggers, clockValue, enqueueAll, hasUserData, isNewer, pendingCount, readOutbox, setState,
} from '../local.ts';
import type { Change } from '../protocol.ts';

let db: TestDb;
jest.mock('../../db/adapter.ts', () => ({ getDb: async () => db }));

/* eslint-disable import/first */
import { saveRoom, saveTenant } from '../../features/rentals/repo.ts';
/* eslint-enable import/first */

const on = async (dev = 'devA') => { await setState(db, 'device', dev); await setState(db, 'enabled', '1'); };
const queued = async () => (await readOutbox(db)).changes;
const count = async (sql: string, ...p: (string | number)[]) => (await db.getFirstAsync<{ n: number }>(sql, ...p))!.n;

beforeEach(async () => { db = await createMigratedDb(); });

describe('capturing local changes', () => {
  test('nothing is queued while sync is off', async () => {
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-19')");
    expect(await pendingCount(db)).toBe(0);
  });

  test('insert, update and delete are stamped with a rising clock and this device; delete sends null', async () => {
    await on();
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-19')");
    const first = (await queued())[0]!;
    await db.runAsync("UPDATE notes SET title = 'b' WHERE id = 'n1'");
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n2', 'x', '2026-12-19')");
    await db.runAsync("DELETE FROM notes WHERE id = 'n2'");
    const changes = await queued();
    expect(changes.map((c) => [c.t, c.id, c.row?.title ?? null, c.dev])).toEqual([['notes', 'n1', 'b', 'devA'], ['notes', 'n2', null, 'devA']]);
    expect(changes[0]!.hlc).toBeGreaterThan(first.hlc);
    expect(changes[0]!.hlc).toBeGreaterThan(Date.now() - 60_000);
  });

  test('device-only settings (PIN, theme, language) are never queued; shared settings are', async () => {
    await on();
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', 'x'), ('theme', 'dark'), ('language', 'hi'), ('deviceId', 'd')");
    expect(await pendingCount(db)).toBe(0);
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('businessName', 'My Shop')");
    expect((await queued()).map((c) => c.row)).toEqual([{ key: 'businessName', value: 'My Shop' }]);
  });

  test('a cascade delete queues the children as deletions too', async () => {
    await db.runAsync("INSERT INTO parties (id, name, updated_at) VALUES ('p1', 'Ramesh', 'x')");
    await db.runAsync("INSERT INTO party_entries (id, party_id, kind, amount, date, created_at) VALUES ('e1', 'p1', 'gave', 100, '2026-12-19', 'x')");
    await on();
    await db.runAsync("DELETE FROM parties WHERE id = 'p1'");
    const changes = await queued();
    expect(changes.map((c) => [c.t, c.id, c.row])).toEqual(expect.arrayContaining([['parties', 'p1', null], ['party_entries', 'e1', null]]));
  });

  test('enqueueAll stamps every row for the first upload, without device-only settings', async () => {
    await setState(db, 'device', 'devA');
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-19')");
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', 'secret')");
    await enqueueAll(db);
    const changes = await queued();
    expect(changes.some((c) => c.t === 'notes' && c.id === 'n1')).toBe(true);
    expect(changes.some((c) => c.t === 'categories')).toBe(true);
    expect(changes.some((c) => c.t === 'settings' && c.id === 'pinHash')).toBe(false);
    expect(new Set(changes.map((c) => c.dev))).toEqual(new Set(['devA']));
  });
});

describe('applying pulled changes', () => {
  const note = (id: string, title: string, hlc: number, dev = 'devB'): Change => ({ t: 'notes', id, hlc, dev, row: { id, title, body: null, date: '2026-12-19', linked_type: null, linked_id: null } });

  test('last writer wins; the device id breaks ties; applied rows are not queued back', async () => {
    await on();
    await applyChanges(db, [note('n1', 'from B', 1000)]);
    expect(await pendingCount(db)).toBe(0);
    await applyChanges(db, [note('n1', 'older', 900)]);
    await applyChanges(db, [note('n1', 'tie, lower device', 1000, 'devA')]);
    expect((await db.getFirstAsync<{ title: string }>("SELECT title FROM notes WHERE id = 'n1'"))!.title).toBe('from B');
    await applyChanges(db, [note('n1', 'tie, higher device', 1000, 'devC')]);
    expect((await db.getFirstAsync<{ title: string }>("SELECT title FROM notes WHERE id = 'n1'"))!.title).toBe('tie, higher device');
    expect(isNewer({ hlc: 2, dev: 'a' }, { hlc: 1, dev: 'z' })).toBe(true);
  });

  test('a pending local edit newer than the pulled version wins; the clock moves past what was seen', async () => {
    await on();
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'mine', '2026-12-19')");
    const mine = (await queued())[0]!.hlc;
    await applyChanges(db, [note('n1', 'theirs', mine - 5)]);
    expect((await db.getFirstAsync<{ title: string }>("SELECT title FROM notes WHERE id = 'n1'"))!.title).toBe('mine');
    const future = Date.now() + 10 * 60_000;
    await applyChanges(db, [note('n9', 'from a fast clock', future)]);
    expect(await clockValue(db)).toBeGreaterThanOrEqual(future);
  });

  test('updating a parent never deletes its children (no INSERT OR REPLACE)', async () => {
    await on();
    await db.runAsync("INSERT INTO parties (id, name, updated_at) VALUES ('p1', 'Ramesh', 'x')");
    await db.runAsync("INSERT INTO party_entries (id, party_id, kind, amount, date, created_at) VALUES ('e1', 'p1', 'gave', 100, '2026-12-19', 'x')");
    const party = await db.getFirstAsync<Record<string, string | number | null>>("SELECT * FROM parties WHERE id = 'p1'");
    await applyChanges(db, [{ t: 'parties', id: 'p1', hlc: Date.now() + 60_000, dev: 'devB', row: { ...party!, name: 'Ramesh Ji' } }]);
    expect(await count("SELECT COUNT(*) AS n FROM party_entries WHERE party_id = 'p1'")).toBe(1);
    expect((await db.getFirstAsync<{ name: string }>("SELECT name FROM parties WHERE id = 'p1'"))!.name).toBe('Ramesh Ji');
  });

  test('children arriving before their parent are fine; deletions remove rows', async () => {
    await on();
    const h = Date.now() + 60_000;
    await applyChanges(db, [
      { t: 'party_entries', id: 'e1', hlc: h, dev: 'devB', row: { id: 'e1', party_id: 'p1', kind: 'got', amount: 50, date: '2026-12-19', created_at: 'x', is_interest: 0 } },
      { t: 'parties', id: 'p1', hlc: h, dev: 'devB', row: { id: 'p1', name: 'Sita', created_at: 'x', updated_at: 'x', kind: 'customer', is_family: 0, interest_rate: 0, interest_period: 'month' } },
    ]);
    expect(await count("SELECT COUNT(*) AS n FROM party_entries WHERE id = 'e1'")).toBe(1);
    await applyChanges(db, [{ t: 'party_entries', id: 'e1', hlc: h + 1, dev: 'devB', row: null }]);
    expect(await count("SELECT COUNT(*) AS n FROM party_entries WHERE id = 'e1'")).toBe(0);
  });

  test('unknown tables and columns (from a newer app version) are ignored', async () => {
    await on();
    const r = await applyChanges(db, [
      { t: 'future_table', id: 'x', hlc: 5, dev: 'devB', row: { id: 'x' } },
      { ...note('n1', 'ok', 5), row: { ...note('n1', 'ok', 5).row!, future_column: 'ignored' } },
    ]);
    expect(r.applied).toBe(1);
    expect((await db.getFirstAsync<{ title: string }>("SELECT title FROM notes WHERE id = 'n1'"))!.title).toBe('ok');
  });

  test('rows whose parent was deleted elsewhere are repaired: optional links cleared, cascade children deleted, both sent on', async () => {
    await on();
    await db.runAsync("INSERT INTO categories (id, name, type, scope) VALUES ('c1', 'Snacks', 'expense', 'home')");
    await db.runAsync("INSERT INTO transactions (id, type, scope, amount, date, category_id) VALUES ('t1', 'expense', 'home', 500, '2026-12-19', 'c1')");
    await db.runAsync("INSERT INTO parties (id, name, updated_at) VALUES ('p1', 'Ramesh', 'x')");
    await db.runAsync("INSERT INTO party_entries (id, party_id, kind, amount, date, created_at) VALUES ('e1', 'p1', 'gave', 100, '2026-12-19', 'x')");
    // Simulate: this device never saw the parents' deletion locally (rows were added offline).
    await db.runAsync('DELETE FROM sync_outbox');
    const later = Date.now() + 60_000;
    // Apply parent deletions while their children exist: as if the other device deleted parents it had no children for.
    await db.execAsync('PRAGMA foreign_keys = OFF');
    await applyChanges(db, [{ t: 'categories', id: 'c1', hlc: later, dev: 'devB', row: null }, { t: 'parties', id: 'p1', hlc: later, dev: 'devB', row: null }]);
    await db.execAsync('PRAGMA foreign_keys = ON');
    expect(await db.getAllAsync('PRAGMA foreign_key_check')).toEqual([]);
    expect((await db.getFirstAsync<{ category_id: string | null; amount: number }>("SELECT category_id, amount FROM transactions WHERE id = 't1'"))).toEqual({ category_id: null, amount: 500 });
    expect(await count("SELECT COUNT(*) AS n FROM party_entries WHERE id = 'e1'")).toBe(0);
    const sent = await queued();
    expect(sent).toEqual(expect.arrayContaining([
      expect.objectContaining({ t: 'transactions', id: 't1', row: expect.objectContaining({ category_id: null }) }),
      expect.objectContaining({ t: 'party_entries', id: 'e1', row: null }),
    ]));
  });

  test('a unique clash (same rent period under another id) keeps the incoming row and deletes the local one everywhere', async () => {
    await db.runAsync("INSERT INTO tenants (id, name, move_in, rent) VALUES ('tn1', 'Asha', '2026-01-01', 500000)");
    await db.runAsync("INSERT INTO rent_entries (id, tenant_id, period_start, period_end, due_date, amount) VALUES ('random1', 'tn1', '2026-12-01', '2026-12-31', '2026-12-01', 500000)");
    await on();
    await applyChanges(db, [{ t: 'rent_entries', id: 're_tn1_2026-12-01', hlc: Date.now() + 60_000, dev: 'devB',
      row: { id: 're_tn1_2026-12-01', tenant_id: 'tn1', period_start: '2026-12-01', period_end: '2026-12-31', due_date: '2026-12-01', amount: 500000, carried_in: 0, prorated: 0 } }]);
    expect((await db.getAllAsync<{ id: string }>('SELECT id FROM rent_entries')).map((r) => r.id)).toEqual(['re_tn1_2026-12-01']);
    expect(await queued()).toEqual([expect.objectContaining({ t: 'rent_entries', id: 'random1', row: null })]);
  });
});

describe('whole-database helpers', () => {
  test('a fresh install holds no user data; one entry does', async () => {
    expect(await hasUserData(db)).toBe(false);
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-19')");
    expect(await hasUserData(db)).toBe(true);
  });

  test('clearLocalData keeps this device\'s own settings and refuses while sync is on', async () => {
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-19')");
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', 'keep'), ('businessName', 'drop')");
    await clearLocalData(db);
    expect(await count('SELECT COUNT(*) AS n FROM notes')).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM categories')).toBe(0);
    const kept = (await db.getAllAsync<{ key: string }>('SELECT key FROM settings')).map((r) => r.key);
    expect(kept).toContain('pinHash');
    expect(kept).not.toContain('businessName');
    await on();
    await expect(clearLocalData(db)).rejects.toThrow();
  });
});

describe('generated rows get the same id on every device', () => {
  test('two devices generating the same tenant\'s rent periods produce identical ids', async () => {
    const ids: string[][] = [];
    for (let i = 0; i < 2; i++) {
      db = await createMigratedDb();
      await db.runAsync("INSERT INTO parties (id, name, updated_at) VALUES ('p1', 'Asha (R1)', 'x')");
      const room = await saveRoom({ name: 'R1', rent: 500000, scope: 'home' });
      await db.runAsync("INSERT INTO tenants (id, name, room_id, move_in, rent, party_id) VALUES ('tn1', 'Asha', ?, '2026-10-05', 500000, 'p1')", room);
      await saveTenant({ name: 'Asha', phone: null, room_id: room, move_in: '2026-10-05', rent: 500000, deposit: 0, id_proof_uri: null, note: null }, 'tn1');
      ids.push((await db.getAllAsync<{ id: string }>("SELECT id FROM rent_entries UNION ALL SELECT id FROM party_entries WHERE source = 'rent' ORDER BY id")).map((r) => r.id));
    }
    expect(ids[0]!.length).toBeGreaterThan(1);
    expect(ids[0]).toEqual(ids[1]);
    expect(ids[0]).toContain('re_tn1_2026-10-05');
    expect(ids[0]).toContain('rc_re_tn1_2026-10-05');
  });
});

describe('updating a phone that used the first (recovery-code) sync', () => {
  test('old triggers are replaced, old queued changes dropped, and saving keeps working', async () => {
    db = createTestDb();
    await migrate(db, { exclusive: false });
    // What the previous app version left behind: same outbox table, triggers keyed on settings.cloudSync.
    await db.execAsync(`
      CREATE TABLE sync_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, row_id TEXT NOT NULL, UNIQUE (tbl, row_id) ON CONFLICT REPLACE);
      INSERT OR REPLACE INTO settings (key, value) VALUES ('cloudSync', '1');
      CREATE TRIGGER "sync_notes_ins" AFTER INSERT ON "notes" WHEN (SELECT value FROM settings WHERE key = 'cloudSync') = '1'
        BEGIN INSERT INTO sync_outbox (tbl, row_id) VALUES ('notes', NEW.id); END;
      INSERT INTO notes (id, title, date) VALUES ('old', 'before update', '2026-12-01');`);
    expect(await count('SELECT COUNT(*) AS n FROM sync_outbox')).toBe(1);

    await installSyncTriggers(db);
    expect(await count('SELECT COUNT(*) AS n FROM sync_outbox')).toBe(0);
    await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('new', 'after update', '2026-12-19')");
    expect(await count('SELECT COUNT(*) AS n FROM sync_outbox')).toBe(0); // not linked to an account yet
    await on();
    await db.runAsync("UPDATE notes SET title = 'linked' WHERE id = 'new'");
    expect((await queued()).map((c) => [c.id, c.row?.title])).toEqual([['new', 'linked']]);
  });
});
