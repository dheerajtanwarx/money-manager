import { createMigratedDb, type TestDb } from '../../../test/sqliteAdapter.ts';
import { exportData, restoreData } from '../backup.ts';
import { parseBackup } from '../logic.ts';
import { insertTx } from '../../expenses/repo.ts';
import { addEntry, addParty } from '../../parties/repo.ts';
import { saveRoom, saveTenant, syncTenantCharges } from '../../rentals/repo.ts';

let db: TestDb;
jest.mock('../../../db/adapter.ts', () => ({ getDb: async () => db }));

const count = async (t: string) => (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`))!.n;

beforeEach(async () => { db = await createMigratedDb(); });

test('backup then restore into a fresh install gives the same data; PIN of the new phone is kept', async () => {
  await insertTx({ type: 'expense', scope: 'home', amount: 12345, date: '2026-12-01', category_id: null, mode: 'cash', note: 'milk "full cream", 2L', attachment_uri: null });
  const p = await addParty({ name: 'Suresh', phone: '98290', kind: 'customer' });
  await addEntry({ party_id: p, kind: 'gave', amount: 50000, date: '2026-11-01', note: null, attachment_uri: null });
  const room = await saveRoom({ name: 'Room 1', rent: 200000, scope: 'home' });
  const tid = await saveTenant({ name: 'Ramesh', phone: null, room_id: room, move_in: '2026-10-15', rent: 200000, deposit: 0, id_proof_uri: null, note: null });
  await syncTenantCharges(tid, '2026-12-03');
  await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pinHash', 'old-phone-pin'), ('businessName', 'My Shop')");

  const json = JSON.stringify(await exportData('2026-12-03T00:00:00Z'));
  const before = await db.getAllAsync('SELECT * FROM v_ledger ORDER BY sort_key');
  const entriesBefore = await count('party_entries');

  // New phone: fresh database with its own PIN
  db = await createMigratedDb();
  await db.runAsync("INSERT INTO settings (key, value) VALUES ('pinHash', 'new-phone-pin')");
  await restoreData(parseBackup(json, 5));

  expect(await db.getAllAsync('SELECT * FROM v_ledger ORDER BY sort_key')).toEqual(before);
  expect(await count('party_entries')).toBe(entriesBefore);
  expect(await count('tenants')).toBe(1);
  expect((await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'pinHash'"))!.value).toBe('new-phone-pin');
  expect((await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'businessName'"))!.value).toBe('My Shop');
});

test('a backup with broken links fails and leaves current data untouched', async () => {
  await insertTx({ type: 'income', scope: 'business', amount: 500, date: '2026-12-01', category_id: null, mode: 'cash', note: 'keep me', attachment_uri: null });
  const bad = parseBackup(JSON.stringify({ app: 'money-manager', schema: 5, createdAt: 'x', tables: {
    party_entries: [{ id: 'e1', party_id: 'missing', kind: 'gave', amount: 1, date: '2026-01-01', is_interest: 0, created_at: 'x' }],
  } }), 5);
  await expect(restoreData(bad)).rejects.toThrow();
  expect(await count('transactions')).toBe(1);
  expect(await count('party_entries')).toBe(0);
});
