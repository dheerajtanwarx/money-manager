import { createMigratedDb, type TestDb } from '../../../test/sqliteAdapter.ts';
import { saveRoom, saveTenant, syncTenantCharges, tenantDetail, moveOut, rentDueSummary, pendingDuesFor } from '../repo.ts';
import { addEntry, listParties } from '../../parties/repo.ts';

let db: TestDb;
// Repositories get the in-memory Node SQLite database instead of expo-sqlite.
jest.mock('../../../db/adapter.ts', () => ({ getDb: async () => db }));

const R = (x: number) => x * 100;

beforeEach(async () => { db = await createMigratedDb(); });

async function setup(moveIn = '2026-10-15') {
  const room = await saveRoom({ name: 'Room 101', rent: R(2000), scope: 'home' });
  const tid = await saveTenant({ name: 'Ramesh', phone: '9829012345', room_id: room, move_in: moveIn, rent: R(2000), deposit: R(5000), id_proof_uri: null, note: null });
  return { room, tid };
}

test('new tenant gets a customer khata with one "You gave" per started period', async () => {
  const { tid } = await setup();
  await syncTenantCharges(tid, '2026-12-03');
  const parties = await listParties('customer', '', 'all', 'name');
  expect(parties.map((p) => p.name)).toEqual(['Ramesh (Room 101)']);
  const d = await tenantDetail(tid, '2026-12-03', 3);
  expect(d!.charges.map((c) => c.date)).toEqual(['2026-11-15', '2026-10-15']);
  expect(d!.balance).toBe(R(4000));
  // Running sync again must not duplicate charges.
  await syncTenantCharges(tid, '2026-12-03');
  expect((await tenantDetail(tid, '2026-12-03', 3))!.balance).toBe(R(4000));
});

test('rent collected in the khata pays the oldest month first and counts as Rent income', async () => {
  const { tid } = await setup();
  await syncTenantCharges(tid, '2026-12-03');
  const d0 = await tenantDetail(tid, '2026-12-03', 3);
  await addEntry({ party_id: d0!.party!.id, kind: 'got', amount: R(3000), date: '2026-12-01', note: null, attachment_uri: null });
  const d = await tenantDetail(tid, '2026-12-03', 3);
  expect(d!.charges.map((c) => [c.date, c.status, c.balance])).toEqual([['2026-11-15', 'overdue', R(1000)], ['2026-10-15', 'paid', 0]]);
  const income = await db.getAllAsync<{ amount: number; category: string }>("SELECT amount, category FROM v_ledger WHERE direction = 'income'");
  expect(income).toEqual([{ amount: R(3000), category: 'Rent' }]);
  expect(await rentDueSummary('2026-12-03', 3)).toEqual({ count: 1, amount: R(1000) });
});

test('a later rent change does not rewrite past months', async () => {
  const { tid, room } = await setup();
  await syncTenantCharges(tid, '2026-12-03');
  await saveTenant({ name: 'Ramesh', phone: null, room_id: room, move_in: '2026-10-15', rent: R(2500), deposit: R(5000), id_proof_uri: null, note: null }, tid);
  await syncTenantCharges(tid, '2026-12-20');
  const d = await tenantDetail(tid, '2026-12-20', 3);
  expect(d!.charges.map((c) => c.amount)).toEqual([R(2500), R(2000), R(2000)]);
});

test('move-out pro-rates the last period and uses the deposit', async () => {
  const { tid } = await setup();
  await syncTenantCharges(tid, '2026-11-20');
  // period 15/11–14/12 = 30 days; out on 24/11 = 10 days
  expect((await pendingDuesFor(tid, '2026-11-24')).dues).toBe(R(2000) + Math.round(R(2000) / 3));
  const res = await moveOut(tid, '2026-11-24', true);
  expect(res.pendingDues).toBe(R(2000) + Math.round(R(2000) / 3));
  expect(res.refund).toBe(R(5000) - res.pendingDues);
  const d = await tenantDetail(tid, '2026-12-31', 3);
  expect(d!.balance).toBe(0);
  expect(d!.tenant.active).toBe(0);
  expect(d!.charges[0]!.prorated).toBe(true);
});
