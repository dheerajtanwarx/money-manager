import { getDb } from '../../db/adapter.ts';
import { partyTotals } from '../parties/repo.ts';
import { totalSalaryOwed } from '../workers/repo.ts';
import { rentDueSummary } from '../rentals/repo.ts';
import type { Paise } from '../../lib/money.ts';
import { addDays, monthEnd, monthKey, monthStart, type ISODate } from '../../lib/date.ts';

export interface Totals { income: Paise; expense: Paise }
export interface ScopeTotals { home: Totals; business: Totals }
export interface DashboardAlerts {
  overdueEmis: number; overdueEmiAmount: Paise;
  emisDueSoon: number; emisDueSoonAmount: Paise;
  rentsDue: number; rentsDueAmount: Paise;
  salaryOwed: Paise;
  udhaarGet: Paise; udhaarGive: Paise;
}
export interface DashboardData { today: Totals; month: ScopeTotals; alerts: DashboardAlerts }

async function totalsBetween(from: ISODate, to: ISODate) {
  const db = await getDb();
  return db.getAllAsync<{ scope: 'home' | 'business'; direction: 'income' | 'expense'; total: number }>(
    'SELECT scope, direction, SUM(amount) AS total FROM v_ledger WHERE date BETWEEN ? AND ? GROUP BY scope, direction',
    from, to,
  );
}

export async function loadDashboard(today: ISODate, dueSoonDays: number, rentOverdueAfterDays = 3): Promise<DashboardData> {
  const db = await getDb();
  const empty = (): Totals => ({ income: 0, expense: 0 });

  const todayTotals = empty();
  for (const r of await totalsBetween(today, today)) todayTotals[r.direction] += r.total ?? 0;

  const month: ScopeTotals = { home: empty(), business: empty() };
  const m = monthKey(today);
  for (const r of await totalsBetween(monthStart(m), monthEnd(m))) month[r.scope][r.direction] += r.total ?? 0;

  // Instalments with outstanding amount; status is derived from today's date.
  const emi = await db.getFirstAsync<{ oc: number; oa: number; sc: number; sa: number }>(`
    WITH o AS (
      SELECT i.due_date, i.amount - COALESCE((SELECT SUM(p.amount) FROM emi_payments p WHERE p.installment_id = i.id), 0) AS bal
        FROM emi_installments i JOIN loans l ON l.id = i.loan_id WHERE l.closed = 0
    )
    SELECT SUM(due_date < ?1) AS oc, SUM(CASE WHEN due_date < ?1 THEN bal END) AS oa,
           SUM(due_date BETWEEN ?1 AND ?2) AS sc, SUM(CASE WHEN due_date BETWEEN ?1 AND ?2 THEN bal END) AS sa
      FROM o WHERE bal > 0`, today, addDays(today, dueSoonDays));

  const rent = await rentDueSummary(today, rentOverdueAfterDays);

  const udhaar = await partyTotals();
  const salaryOwed = await totalSalaryOwed(today);

  return {
    today: todayTotals,
    month,
    alerts: {
      overdueEmis: emi?.oc ?? 0, overdueEmiAmount: emi?.oa ?? 0,
      emisDueSoon: emi?.sc ?? 0, emisDueSoonAmount: emi?.sa ?? 0,
      rentsDue: rent.count, rentsDueAmount: rent.amount,
      salaryOwed,
      udhaarGet: udhaar.get,
      udhaarGive: udhaar.give,
    },
  };
}
