import { createMigratedDb, type TestDb } from '../../../test/sqliteAdapter.ts';
import { clearDemo, hasDemoData, seedDemo } from '../demo.ts';
import { insertTx } from '../../expenses/repo.ts';
import { loadDashboard } from '../../dashboard/repo.ts';
import { loadReport } from '../../reports/repo.ts';

let db: TestDb;
jest.mock('../../../db/adapter.ts', () => ({ getDb: async () => db }));

const total = async () => (await db.getFirstAsync<{ n: number }>(
  `SELECT (SELECT COUNT(*) FROM transactions) + (SELECT COUNT(*) FROM parties) + (SELECT COUNT(*) FROM party_entries) + (SELECT COUNT(*) FROM workers)
        + (SELECT COUNT(*) FROM loans) + (SELECT COUNT(*) FROM emi_installments) + (SELECT COUNT(*) FROM tenants) + (SELECT COUNT(*) FROM rooms)
        + (SELECT COUNT(*) FROM rent_entries) + (SELECT COUNT(*) FROM notes) AS n`))!.n;

beforeEach(async () => { db = await createMigratedDb(); });

test('demo data fills every module, and clearing removes only demo rows', async () => {
  await insertTx({ type: 'expense', scope: 'home', amount: 777, date: '2026-12-02', category_id: null, mode: 'cash', note: 'mine', attachment_uri: null });
  const before = await total();

  await seedDemo('2026-12-03');
  expect(await hasDemoData()).toBe(true);
  await seedDemo('2026-12-03'); // second call does nothing
  const dash = await loadDashboard('2026-12-03', 7, 3);
  expect(dash.alerts.rentsDue).toBe(1);
  expect(dash.alerts.overdueEmis + dash.alerts.emisDueSoon).toBeGreaterThan(0);
  expect(dash.alerts.udhaarGet).toBeGreaterThan(0);
  const rep = await loadReport('2026-11-01', '2026-11-30', '2026-12-03', { dueSoonDays: 7, rentOverdueAfterDays: 3 });
  expect(rep.rows.length).toBeGreaterThan(30);
  expect(rep.salary.map((s) => s.name).sort()).toEqual(['Mohan', 'Raju']);
  expect(rep.emi[0]!.outstanding).toBeGreaterThan(0);

  await clearDemo();
  expect(await hasDemoData()).toBe(false);
  expect(await total()).toBe(before);
  expect(await db.getFirstAsync<{ note: string }>('SELECT note FROM transactions')).toEqual({ note: 'mine' });
});
