import { addDays, daysInMonth, diffDays, monthEnd, monthKey, monthStart, overlapDaysInMonth, addMonthsKey, type ISODate, type MonthKey } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';

export type SalaryType = 'monthly' | 'daily' | 'per_job';
export type PaymentKind = 'advance' | 'partial' | 'full' | 'bonus' | 'job';

export interface WorkerTerms { salary_type: SalaryType; salary_amount: Paise; joining_date: ISODate; leaving_date: ISODate | null }
/** from_date = day the worker left (worked that day); to_date = day they return (work that day). */
export interface LeaveRec { from_date: ISODate; to_date: ISODate; days: number; deduction_amount: Paise; is_manual: number | boolean }
export interface PaymentRec { amount: Paise; date: ISODate; kind: PaymentKind; period_month: MonthKey | null }

/** Default absent days: leaves on the 5th, back on the 12th -> absent 6th..11th = 6 days. */
export function autoAbsentDays(from: ISODate, to: ISODate): number {
  return Math.max(0, diffDays(from, to) - 1);
}

/** Inclusive absent date range, or null if no days. Starts the day after leaving. */
export function absentRange(leave: Pick<LeaveRec, 'from_date' | 'days'>): { start: ISODate; end: ISODate } | null {
  if (leave.days <= 0) return null;
  return { start: addDays(leave.from_date, 1), end: addDays(leave.from_date, leave.days) };
}

function clip(a: ISODate, b: ISODate, lo: ISODate, hi: ISODate): [ISODate, ISODate] | null {
  const s = a > lo ? a : lo;
  const e = b < hi ? b : hi;
  return s <= e ? [s, e] : null;
}

/** Window in which the worker is employed and the month is "earned" (up to asOf). */
function employedWindow(w: WorkerTerms, month: MonthKey, asOf: ISODate): [ISODate, ISODate] | null {
  const hi = [monthEnd(month), w.leaving_date ?? '9999-12-31', asOf].sort()[0]!;
  return clip(w.joining_date, hi, monthStart(month), monthEnd(month));
}

export function employedDays(w: WorkerTerms, month: MonthKey, asOf: ISODate): number {
  const win = employedWindow(w, month, asOf);
  return win ? diffDays(win[0], win[1]) + 1 : 0;
}

/** Absent days of one leave that fall in the month, inside the employed window. */
export function absentDaysInMonth(w: WorkerTerms, leave: LeaveRec, month: MonthKey, asOf: ISODate): number {
  const r = absentRange(leave);
  const win = employedWindow(w, month, asOf);
  if (!r || !win) return 0;
  const c = clip(r.start, r.end, win[0], win[1]);
  return c ? overlapDaysInMonth(c[0], c[1], month) : 0;
}

/** Gross pay for the month before leave deductions. */
export function grossEarned(w: WorkerTerms, month: MonthKey, asOf: ISODate): Paise {
  if (w.salary_type === 'per_job') {
    return monthKey(w.joining_date) === month && w.joining_date <= asOf ? w.salary_amount : 0;
  }
  const days = employedDays(w, month, asOf);
  if (w.salary_type === 'daily') return w.salary_amount * days;
  return Math.round((w.salary_amount * days) / daysInMonth(month));
}

/**
 * Automatic deduction for one leave inside one month.
 *  monthly: salary ÷ days-in-that-month × absent days
 *  daily:   wage × absent days
 *  per_job: none
 */
export function autoDeduction(w: WorkerTerms, absentDays: number, month: MonthKey): Paise {
  if (absentDays <= 0 || w.salary_type === 'per_job') return 0;
  if (w.salary_type === 'daily') return w.salary_amount * absentDays;
  return Math.round((w.salary_amount * absentDays) / daysInMonth(month));
}

/** Deduction for one leave across all its months (used to pre-fill the leave form). */
export function leaveDeductionTotal(w: WorkerTerms, leave: Pick<LeaveRec, 'from_date' | 'days'>): { total: Paise; byMonth: { month: MonthKey; days: number; amount: Paise }[] } {
  const r = absentRange(leave);
  if (!r) return { total: 0, byMonth: [] };
  const byMonth: { month: MonthKey; days: number; amount: Paise }[] = [];
  for (let m = monthKey(r.start); m <= monthKey(r.end); m = addMonthsKey(m, 1)) {
    const days = overlapDaysInMonth(r.start, r.end, m);
    byMonth.push({ month: m, days, amount: autoDeduction(w, days, m) });
  }
  return { total: byMonth.reduce((s, x) => s + x.amount, 0), byMonth };
}

/** Deduction of one leave that belongs to `month`. Manual amounts are split by absent-day share. */
export function leaveDeductionInMonth(w: WorkerTerms, leave: LeaveRec, month: MonthKey, asOf: ISODate): Paise {
  const days = absentDaysInMonth(w, leave, month, asOf);
  if (days === 0) return 0;
  if (!leave.is_manual) return autoDeduction(w, days, month);
  if (leave.days <= 0) return 0;
  return Math.round((leave.deduction_amount * days) / leave.days);
}

export function paymentMonth(p: PaymentRec): MonthKey {
  return p.period_month ?? monthKey(p.date);
}

export interface MonthLedger {
  month: MonthKey;
  opening: Paise;
  employedDays: number;
  gross: Paise;
  absentDays: number;
  deduction: Paise;
  bonus: Paise;
  /** Salary payments (advance / partial / full), excluding bonus. */
  paid: Paise;
  /** opening + gross − deduction − paid. > 0 = owed to worker, < 0 = advance with worker. */
  closing: Paise;
}

export function monthLedger(w: WorkerTerms, leaves: readonly LeaveRec[], payments: readonly PaymentRec[], month: MonthKey, opening: Paise, asOf: ISODate): MonthLedger {
  const gross = grossEarned(w, month, asOf);
  let absentDays = 0;
  let deduction = 0;
  for (const l of leaves) {
    absentDays += absentDaysInMonth(w, l, month, asOf);
    deduction += leaveDeductionInMonth(w, l, month, asOf);
  }
  deduction = Math.min(deduction, gross); // never deduct more than was earned that month
  let bonus = 0;
  let paid = 0;
  for (const p of payments) {
    if (paymentMonth(p) !== month) continue;
    if (p.kind === 'bonus') bonus += p.amount;
    else paid += p.amount;
  }
  return {
    month, opening, employedDays: employedDays(w, month, asOf), gross, absentDays, deduction, bonus, paid,
    closing: opening + gross - deduction - paid,
  };
}

/** Month-by-month ledger from the joining month (or earliest payment) to asOf's month; balances carry forward. */
export function workerLedger(w: WorkerTerms, leaves: readonly LeaveRec[], payments: readonly PaymentRec[], asOf: ISODate): MonthLedger[] {
  const months = payments.map(paymentMonth);
  let first = [monthKey(w.joining_date), ...months].sort()[0]!;
  const last = [monthKey(asOf), ...months].sort().reverse()[0]!;
  const rows: MonthLedger[] = [];
  let opening = 0;
  for (; first <= last; first = addMonthsKey(first, 1)) {
    const row = monthLedger(w, leaves, payments, first, opening, asOf);
    rows.push(row);
    opening = row.closing;
  }
  return rows;
}

export function balanceDue(w: WorkerTerms, leaves: readonly LeaveRec[], payments: readonly PaymentRec[], asOf: ISODate): Paise {
  const rows = workerLedger(w, leaves, payments, asOf);
  return rows.length ? rows[rows.length - 1]!.closing : 0;
}
