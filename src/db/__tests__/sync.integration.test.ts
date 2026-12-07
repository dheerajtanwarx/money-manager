import { createMigratedDb, type TestDb } from '../../test/sqliteAdapter';
import { clearOutbox, enqueueAll, pendingCount, readOutbox } from '../sync';
import { exportData, restoreData } from '../../features/settings/backup';

let db: TestDb;
jest.mock('../client', () => ({ getDb: async () => db }));

const sdb = () => db as never;
const syncOn = () => db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('cloudSync', '1')");

beforeEach(async () => { db = await createMigratedDb(); });

test('nothing is queued while cloud sync is off', async () => {
  await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-07')");
  expect(await pendingCount(sdb())).toBe(0);
});

test('insert, update and delete are queued once per row with current values; delete sends null', async () => {
  await syncOn();
  await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-07')");
  await db.runAsync("UPDATE notes SET title = 'b' WHERE id = 'n1'");
  await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n2', 'x', '2026-12-07')");
  await db.runAsync("DELETE FROM notes WHERE id = 'n2'");
  const { seqs, changes } = await readOutbox(sdb());
  expect(changes).toEqual([
    { t: 'notes', id: 'n1', row: expect.objectContaining({ id: 'n1', title: 'b' }) },
    { t: 'notes', id: 'n2', row: null },
  ]);
  await clearOutbox(sdb(), seqs);
  expect(await pendingCount(sdb())).toBe(0);
});

test('device-only settings (PIN, sync key) are never queued; shared settings are', async () => {
  await syncOn();
  await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', 'x'), ('cloudSyncKey', 'k'), ('lastCloudSyncAt', 'now')");
  expect(await pendingCount(sdb())).toBe(0);
  await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('businessName', 'My Shop')");
  const { changes } = await readOutbox(sdb());
  expect(changes).toEqual([{ t: 'settings', id: 'businessName', row: { key: 'businessName', value: 'My Shop' } }]);
});

test('a change made while sending stays queued', async () => {
  await syncOn();
  await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-07')");
  const { seqs } = await readOutbox(sdb());
  await db.runAsync("UPDATE notes SET title = 'b' WHERE id = 'n1'"); // edited while the request was in flight
  await clearOutbox(sdb(), seqs);
  expect((await readOutbox(sdb())).changes).toEqual([{ t: 'notes', id: 'n1', row: expect.objectContaining({ title: 'b' }) }]);
});

test('enqueueAll queues every row (without device-only settings); outbox is not part of backups', async () => {
  await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('n1', 'a', '2026-12-07')");
  await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', 'secret')");
  await enqueueAll(sdb());
  const { changes } = await readOutbox(sdb(), 10_000);
  expect(changes.some((c) => c.t === 'notes' && c.id === 'n1')).toBe(true);
  expect(changes.some((c) => c.t === 'settings' && c.id === 'pinHash')).toBe(false);
  expect(changes.every((c) => c.row !== null)).toBe(true);
  expect(Object.keys((await exportData()).tables)).not.toContain('sync_outbox');
});

test('restoring a backup while sync is on queues deletes for old rows and upserts for new ones', async () => {
  await db.runAsync("INSERT INTO notes (id, title, date) VALUES ('old', 'a', '2026-12-07')");
  const backup = await exportData();
  backup.tables.notes = [{ id: 'new', title: 'b', body: null, date: '2026-12-07', linked_type: null, linked_id: null }];
  await syncOn();
  await restoreData(backup);
  const { changes } = await readOutbox(sdb(), 10_000);
  expect(changes.find((c) => c.id === 'old')).toEqual({ t: 'notes', id: 'old', row: null });
  expect(changes.find((c) => c.id === 'new')?.row).toEqual(expect.objectContaining({ title: 'b' }));
});
