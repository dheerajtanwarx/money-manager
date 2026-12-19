import { addMonthsKey, clampedDate, diffDays, monthKey, type ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';

/**
 * EMI schedule & status. `firstDue` is the date of the 1st EMI; every later EMI falls on `dueDay`
 * of the following months, clamped to the month's last day (due day 31 -> 28/29 Feb, 30 Apr…).
 */
export interface LoanTerms { emi_amount: Paise; start_date: ISODate; due_day: number; tenure: number; principal: Paise; interest_rate: number | null }
export interface ScheduleItem { seq: number; due_date: ISODate; amount: Paise }

export function buildSchedule(l: Pick<LoanTerms, 'emi_amount' | 'start_date' | 'due_day' | 'tenure'>): ScheduleItem[] {
  const first = monthKey(l.start_date);
  return Array.from({ length: Math.max(0, l.tenure) }, (_, i) => ({
    seq: i + 1,
    due_date: i === 0 ? l.start_date : clampedDate(addMonthsKey(first, i), l.due_day),
    amount: l.emi_amount,
  }));
}

export type EmiStatus = 'paid' | 'overdue' | 'due' | 'upcoming';

/**
 * paid: fully paid · overdue: due date passed and not fully paid ·
 * due: due within `dueSoonDays` (incl. today) or partly paid · upcoming: later.
 */
export function installmentStatus(i: { due_date: ISODate; amount: Paise }, paid: Paise, today: ISODate, dueSoonDays = 7): EmiStatus {
  if (paid >= i.amount) return 'paid';
  if (i.due_date < today) return 'overdue';
  if (paid > 0 || diffDays(today, i.due_date) <= dueSoonDays) return 'due';
  return 'upcoming';
}

export interface InstallmentState extends ScheduleItem { id: string; paid: Paise; balance: Paise; status: EmiStatus; lastPaidDate: ISODate | null }

export interface LoanSummary {
  totalPayable: Paise;
  totalPaid: Paise;
  outstanding: Paise;
  paidCount: number;
  remainingCount: number;
  overdueCount: number;
  overdueAmount: Paise;
  next: InstallmentState | null;
  /** Due date of the last unpaid EMI, or the last payment date if fully paid. */
  expectedClosing: ISODate | null;
  closed: boolean;
}

export function loanSummary(items: readonly InstallmentState[]): LoanSummary {
  const totalPayable = items.reduce((s, x) => s + x.amount, 0);
  const totalPaid = items.reduce((s, x) => s + Math.min(x.paid, x.amount), 0);
  const unpaid = items.filter((x) => x.status !== 'paid');
  const overdue = unpaid.filter((x) => x.status === 'overdue');
  const lastPaid = items.map((x) => x.lastPaidDate).filter((d): d is string => !!d).sort().pop() ?? null;
  return {
    totalPayable,
    totalPaid,
    outstanding: totalPayable - totalPaid,
    paidCount: items.length - unpaid.length,
    remainingCount: unpaid.length,
    overdueCount: overdue.length,
    overdueAmount: overdue.reduce((s, x) => s + x.balance, 0),
    next: unpaid[0] ?? null,
    expectedClosing: unpaid.length ? unpaid[unpaid.length - 1]!.due_date : lastPaid,
    closed: items.length > 0 && unpaid.length === 0,
  };
}

/**
 * Splits a payment over instalments starting from `fromSeq`: fills the remaining balance of each
 * in order, so paying ₹15,000 against a ₹10,000 EMI also pays ₹5,000 of the next one.
 * Anything left after the last instalment is put on the last one.
 */
export function allocatePayment(items: readonly Pick<InstallmentState, 'id' | 'seq' | 'balance'>[], amount: Paise, fromSeq: number): { installment_id: string; amount: Paise }[] {
  const out: { installment_id: string; amount: Paise }[] = [];
  let left = amount;
  const ordered = [...items].sort((a, b) => a.seq - b.seq).filter((x) => x.seq >= fromSeq);
  for (const it of ordered) {
    if (left <= 0) break;
    if (it.balance <= 0) continue;
    const take = Math.min(left, it.balance);
    out.push({ installment_id: it.id, amount: take });
    left -= take;
  }
  if (left > 0) {
    const target = out[out.length - 1]?.installment_id ?? ordered[ordered.length - 1]?.id ?? items[items.length - 1]?.id;
    if (target) {
      const existing = out.find((o) => o.installment_id === target);
      if (existing) existing.amount += left;
      else out.push({ installment_id: target, amount: left });
    }
  }
  return out;
}

/** Standard EMI for a reducing-balance loan: P·r·(1+r)^n / ((1+r)^n − 1), r = annual% / 12 / 100. */
export function calcEmi(principal: Paise, annualRate: number, months: number): Paise {
  if (months <= 0) return 0;
  const r = annualRate / 12 / 100;
  if (r === 0) return Math.round(principal / months);
  const f = Math.pow(1 + r, months);
  return Math.round((principal * r * f) / (f - 1));
}

/** Principal still owed after `paidCount` EMIs (reducing balance). Only meaningful when a rate is known. */
export function principalOutstanding(principal: Paise, annualRate: number, emi: Paise, paidCount: number): Paise {
  const r = annualRate / 12 / 100;
  let bal = principal;
  for (let i = 0; i < paidCount && bal > 0; i++) bal = bal + Math.round(bal * r) - emi;
  return Math.max(0, bal);
}

/** Dates on which to remind about one instalment (N days before and on the due date), never in the past. */
export function reminderDates(dueDate: ISODate, daysBefore: number, today: ISODate): ISODate[] {
  const out: ISODate[] = [];
  if (daysBefore > 0) {
    const d = new Date(dueDate + 'T00:00:00');
    d.setDate(d.getDate() - daysBefore);
    const before = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (before >= today) out.push(before);
  }
  if (dueDate >= today) out.push(dueDate);
  return out;
}
