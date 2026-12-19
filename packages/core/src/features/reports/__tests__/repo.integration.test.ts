import { createMigratedDb, type TestDb } from '../../../test/sqliteAdapter.ts';
import { insertTx } from '../../expenses/repo.ts';
import { saveWorker, savePayment } from '../../workers/repo.ts';
import { saveLoan, loanDetail, payEmi } from '../../emi/repo.ts';
import { saveRoom, saveTenant, syncTenantCharges, tenantDetail } from '../../rentals/repo.ts';
import { addEntry, addParty } from '../../parties/repo.ts';
import { loadReport } from '../repo.ts';
import { categoryShares, totalsByScope } from '../logic.ts';

let db: TestDb;
jest.mock('../../../db/adapter.ts', () => ({ getDb: async () => db }));

const R = (x: number) => x * 100;
const cat = async (name: string) => (await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE name = ?', name))!.id;

beforeEach(async () => { db = await createMigratedDb(); });

test('report counts every money movement exactly once, by scope and category', async () => {
  // Kulfi sale (business income) and milk (business expense), a home expense
  await insertTx({ type: 'income', scope: 'business', amount: R(5000), date: '2026-11-10', category_id: await cat('Kulfi Sale'), mode: 'cash', note: null, attachment_uri: null });
  await insertTx({ type: 'expense', scope: 'business', amount: R(1200), date: '2026-11-11', category_id: await cat('Milk'), mode: 'cash', note: null, attachment_uri: null });
  await insertTx({ type: 'expense', scope: 'home', amount: R(300), date: '2026-11-12', category_id: null, mode: 'upi', note: 'tea', attachment_uri: null });
  // Salary (business), EMI (home), rent collected (home)
  const w = await saveWorker({ name: 'Raju', phone: null, salary_type: 'monthly', salary_amount: R(9000), joining_date: '2026-10-01', leaving_date: null, scope: 'business', active: true, notes: null });
  await savePayment({ worker_id: w, amount: R(2000), date: '2026-11-15', kind: 'advance', mode: 'cash', period_month: null, note: null });
  const loanId = await saveLoan({ name: 'Bike', lender: null, principal: R(60000), emi_amount: R(3000), start_date: '2026-10-05', due_day: 5, tenure: 20, interest_rate: null, scope: 'home', remind: false, note: null });
  await payEmi((await loanDetail(loanId, '2026-12-03', 7))!, 1, R(3000), '2026-11-05', 'upi', null);
  const room = await saveRoom({ name: 'Room 1', rent: R(2000), scope: 'home' });
  const tid = await saveTenant({ name: 'Ramesh', phone: null, room_id: room, move_in: '2026-11-01', rent: R(2000), deposit: 0, id_proof_uri: null, note: null });
  await syncTenantCharges(tid, '2026-12-03');
  const tn = await tenantDetail(tid, '2026-12-03', 3);
  await addEntry({ party_id: tn!.party!.id, kind: 'got', amount: R(1500), date: '2026-11-20', note: null, attachment_uri: null });
  // Udhaar given to a friend is NOT income/expense
  const friend = await addParty({ name: 'Suresh', phone: null, kind: 'customer' });
  await addEntry({ party_id: friend, kind: 'got', amount: R(500), date: '2026-11-22', note: 'repaid', attachment_uri: null });
  await addEntry({ party_id: friend, kind: 'gave', amount: R(999), date: '2026-11-21', note: 'not rent', attachment_uri: null });

  const r = await loadReport('2026-11-01', '2026-11-30', '2026-12-03', { dueSoonDays: 7, rentOverdueAfterDays: 3 });
  const tot = totalsByScope(r.rows);
  expect(tot.business).toEqual({ income: R(5000), expense: R(1200 + 2000), net: R(1800) });
  expect(tot.home).toEqual({ income: R(1500), expense: R(300 + 3000), net: R(-1800) });
  expect(categoryShares(r.rows, 'expense').map((s) => s.name)).toEqual(['EMI', 'Salary', 'Milk', expect.any(String)]);

  expect(r.salary).toEqual([{ worker_id: w, name: 'Raju', paid: R(2000), balance: expect.any(Number) }]);
  expect(r.emi[0]).toMatchObject({ name: 'Bike', paidInRange: R(3000), outstanding: R(57000) });
  expect(r.rent).toEqual({ expected: R(2000), collected: R(1500), pending: R(500), collectedInRange: R(1500) });

  // Outside the range nothing shows
  const empty = await loadReport('2025-01-01', '2025-01-31', '2026-12-03', { dueSoonDays: 7, rentOverdueAfterDays: 3 });
  expect(empty.rows).toEqual([]);
});
