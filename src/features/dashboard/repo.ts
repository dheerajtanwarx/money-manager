import { getDb } from '../../db/client';
import type { Paise } from '../../lib/money';
import { addDays, monthEnd, monthKey, monthStart, type ISODate } from '../../lib/date';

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

export async function loadDashboard(today: ISODate, dueSoonDays: number): Promise<DashboardData> {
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

  const rent = await db.getFirstAsync<{ c: number; a: number }>(`
    WITH o AS (
      SELECT e.amount + e.carried_in - COALESCE((SELECT SUM(p.amount) FROM rent_payments p WHERE p.rent_entry_id = e.id), 0) AS bal
        FROM rent_entries e JOIN tenants t ON t.id = e.tenant_id WHERE e.due_date <= ?
    )
    SELECT COUNT(*) AS c, SUM(bal) AS a FROM o WHERE bal > 0`, today);

  // Principal outstanding only; interest is added once the Udhaar module lands.
  const udhaar = await db.getAllAsync<{ direction: 'give' | 'take'; bal: number }>(`
    SELECT d.direction, SUM(d.principal - COALESCE((SELECT SUM(p.amount - p.interest_part) FROM debt_payments p WHERE p.debt_id = d.id), 0)) AS bal
      FROM debts d WHERE d.status = 'open' GROUP BY d.direction`);

  return {
    today: todayTotals,
    month,
    alerts: {
      overdueEmis: emi?.oc ?? 0, overdueEmiAmount: emi?.oa ?? 0,
      emisDueSoon: emi?.sc ?? 0, emisDueSoonAmount: emi?.sa ?? 0,
      rentsDue: rent?.c ?? 0, rentsDueAmount: rent?.a ?? 0,
      salaryOwed: 0, // computed from worker ledgers in phase 3
      udhaarGet: udhaar.find((r) => r.direction === 'give')?.bal ?? 0,
      udhaarGive: udhaar.find((r) => r.direction === 'take')?.bal ?? 0,
    },
  };
}
