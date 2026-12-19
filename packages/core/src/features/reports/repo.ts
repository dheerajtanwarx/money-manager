import { getDb } from '../../db/adapter.ts';
import type { LedgerRow } from '../../db/types.ts';
import { addMonthsKey, monthKey, monthStart, type ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { listLoanDetails } from '../emi/repo.ts';
import { allTenantDetails, monthCollection } from '../rentals/repo.ts';
import { workerSummaries } from '../workers/repo.ts';
import type { MonthSummary } from '../rentals/logic.ts';

export interface SalaryRow { worker_id: string; name: string; paid: Paise; balance: Paise }
export interface EmiRow { loan_id: string; name: string; paidInRange: Paise; outstanding: Paise; overdueCount: number }

export interface ReportData {
  rows: LedgerRow[];
  /** Ledger rows for the 6 months ending with the range's last month (for the trend chart). */
  trendRows: LedgerRow[];
  salary: SalaryRow[];
  emi: EmiRow[];
  rent: MonthSummary & { collectedInRange: Paise };
}

export async function loadReport(from: ISODate, to: ISODate, today: ISODate, opts: { dueSoonDays: number; rentOverdueAfterDays: number }): Promise<ReportData> {
  const db = await getDb();
  const trendFrom = monthStart(addMonthsKey(monthKey(to), -5));
  const [rows, trendRows, paidRows, workers, loans, tenants, emiPaid] = await Promise.all([
    db.getAllAsync<LedgerRow>('SELECT * FROM v_ledger WHERE date BETWEEN ? AND ? ORDER BY date, sort_key', from, to),
    db.getAllAsync<LedgerRow>('SELECT * FROM v_ledger WHERE date BETWEEN ? AND ?', trendFrom, to),
    db.getAllAsync<{ worker_id: string; paid: number }>('SELECT worker_id, SUM(amount) AS paid FROM worker_payments WHERE date BETWEEN ? AND ? GROUP BY worker_id', from, to),
    workerSummaries(today),
    listLoanDetails(today, opts.dueSoonDays),
    allTenantDetails(today, opts.rentOverdueAfterDays),
    db.getAllAsync<{ loan_id: string; paid: number }>(
      `SELECT i.loan_id, SUM(p.amount) AS paid FROM emi_payments p JOIN emi_installments i ON i.id = p.installment_id
        WHERE p.date BETWEEN ? AND ? GROUP BY i.loan_id`, from, to),
  ]);
  const salary = workers
    .map((w) => ({ worker_id: w.id, name: w.name, paid: paidRows.find((p) => p.worker_id === w.id)?.paid ?? 0, balance: w.balance }))
    .filter((w) => w.paid > 0 || w.balance !== 0)
    .sort((a, b) => b.paid - a.paid);
  const emi = loans.map((l) => ({
    loan_id: l.loan.id, name: l.loan.name, paidInRange: emiPaid.find((p) => p.loan_id === l.loan.id)?.paid ?? 0,
    outstanding: l.summary.outstanding, overdueCount: l.summary.overdueCount,
  })).filter((l) => l.paidInRange > 0 || l.outstanding > 0);
  const collectedInRange = rows.filter((r) => r.direction === 'income' && r.category === 'Rent').reduce((s, r) => s + r.amount, 0);
  return { rows, trendRows, salary, emi, rent: { ...monthCollection(tenants, from, to), collectedInRange } };
}
