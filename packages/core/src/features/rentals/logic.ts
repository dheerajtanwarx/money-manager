import { addDays, addMonthsKey, clampedDate, diffDays, monthKey, type ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';

/**
 * Rent cycles run from the move-in date: moved in 15/03 -> 15/03–14/04, 15/04–14/05 …
 * Moved in on the 31st -> the cycle starts on the 31st, or the month's last day in short months.
 * Rent is due on the first day of each period. A move-out inside a period pro-rates that period by days.
 */
export interface RentPeriod { start: ISODate; end: ISODate; due: ISODate; amount: Paise; fullAmount: Paise; prorated: boolean }

export function periodStart(moveIn: ISODate, k: number): ISODate {
  return clampedDate(addMonthsKey(monthKey(moveIn), k), Number(moveIn.slice(8, 10)));
}

/** Periods that have started on or before `asOf` (and before move-out). */
export function rentPeriods(moveIn: ISODate, moveOut: ISODate | null, rent: Paise, asOf: ISODate): RentPeriod[] {
  const out: RentPeriod[] = [];
  const last = moveOut && moveOut < asOf ? moveOut : asOf;
  for (let k = 0; k < 1200; k++) {
    const start = periodStart(moveIn, k);
    if (start > last) break;
    const end = addDays(periodStart(moveIn, k + 1), -1);
    let amount = rent;
    let prorated = false;
    if (moveOut && moveOut < end) {
      const total = diffDays(start, end) + 1;
      const used = diffDays(start, moveOut) + 1;
      amount = Math.round((rent * used) / total);
      prorated = true;
    }
    out.push({ start, end: prorated && moveOut ? moveOut : end, due: start, amount, fullAmount: rent, prorated });
  }
  return out;
}

/** The period containing `date` (even if it has not been charged yet). */
export function currentPeriod(moveIn: ISODate, date: ISODate): { start: ISODate; end: ISODate } {
  let k = 0;
  while (periodStart(moveIn, k + 1) <= date && k < 1200) k++;
  return { start: periodStart(moveIn, k), end: addDays(periodStart(moveIn, k + 1), -1) };
}

export type RentStatus = 'paid' | 'partial' | 'due' | 'overdue' | 'upcoming';

export interface Charge { id: string; date: ISODate; amount: Paise }
export interface ChargeState extends Charge { paid: Paise; balance: Paise; status: RentStatus }

/**
 * Applies everything received (khata "You got" total) to the oldest charges first, so a partial
 * payment's shortfall carries forward. Status per charge:
 *   paid · overdue (balance left and more than `overdueAfterDays` past due) ·
 *   partial (some paid, not overdue yet) · due (nothing paid, within grace) · upcoming (not due yet).
 */
export function allocateFifo(charges: readonly Charge[], received: Paise, today: ISODate, overdueAfterDays: number): ChargeState[] {
  let left = Math.max(0, received);
  return [...charges].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((c) => {
    const paid = Math.min(left, c.amount);
    left -= paid;
    const balance = c.amount - paid;
    let status: RentStatus;
    if (balance <= 0) status = 'paid';
    else if (c.date > today) status = 'upcoming';
    else if (diffDays(c.date, today) > overdueAfterDays) status = 'overdue';
    else status = paid > 0 ? 'partial' : 'due';
    return { ...c, paid, balance, status };
  });
}

export interface MoveOutResult { pendingDues: Paise; deposit: Paise; adjusted: Paise; refund: Paise; stillOwed: Paise }

/** Deposit is used to clear pending dues; the rest is refunded, or the tenant still owes the difference. */
export function moveOutSettlement(pendingDues: Paise, deposit: Paise, useDeposit = true): MoveOutResult {
  const dues = Math.max(0, pendingDues);
  const adjusted = useDeposit ? Math.min(dues, deposit) : 0;
  return { pendingDues: dues, deposit, adjusted, refund: deposit - adjusted, stillOwed: dues - adjusted };
}

export interface MonthSummary { expected: Paise; collected: Paise; pending: Paise }

/** Expected vs collected vs pending for charges due within [from, to]. */
export function collectionSummary(states: readonly ChargeState[], from: ISODate, to: ISODate): MonthSummary {
  const inRange = states.filter((s) => s.date >= from && s.date <= to);
  const expected = inRange.reduce((s, x) => s + x.amount, 0);
  const collected = inRange.reduce((s, x) => s + x.paid, 0);
  return { expected, collected, pending: expected - collected };
}
