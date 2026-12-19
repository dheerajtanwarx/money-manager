import dayjs, { type Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import relativeTime from 'dayjs/plugin/relativeTime.js';

dayjs.extend(customParseFormat);
dayjs.extend(relativeTime);

/** Dates are stored as ISO "YYYY-MM-DD" strings and displayed as "DD/MM/YYYY". */
export type ISODate = string;
export type MonthKey = string; // "YYYY-MM"

export const ISO_FMT = 'YYYY-MM-DD';
export const DISPLAY_FMT = 'DD/MM/YYYY';

export function d(date: ISODate | Dayjs | Date): Dayjs {
  return dayjs.isDayjs(date) ? date : dayjs(date);
}

export function todayISO(): ISODate {
  return dayjs().format(ISO_FMT);
}

export function toISO(date: Dayjs | Date): ISODate {
  return dayjs(date).format(ISO_FMT);
}

export function formatDate(iso: ISODate | null | undefined): string {
  if (!iso) return '';
  return dayjs(iso, ISO_FMT).format(DISPLAY_FMT);
}

/** Parse "DD/MM/YYYY" typed by the user. Returns null if invalid. */
export function parseDisplayDate(text: string): ISODate | null {
  const p = dayjs(text.trim(), DISPLAY_FMT, true);
  return p.isValid() ? p.format(ISO_FMT) : null;
}

export function monthKey(iso: ISODate): MonthKey {
  return iso.slice(0, 7);
}

export function daysInMonth(month: MonthKey): number {
  return dayjs(month + '-01').daysInMonth();
}

export function monthStart(month: MonthKey): ISODate {
  return month + '-01';
}

export function monthEnd(month: MonthKey): ISODate {
  return dayjs(month + '-01').endOf('month').format(ISO_FMT);
}

export function addDays(iso: ISODate, n: number): ISODate {
  return dayjs(iso).add(n, 'day').format(ISO_FMT);
}

export function addMonthsKey(month: MonthKey, n: number): MonthKey {
  return dayjs(month + '-01').add(n, 'month').format('YYYY-MM');
}

/** Whole days from a to b (b - a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return dayjs(b).startOf('day').diff(dayjs(a).startOf('day'), 'day');
}

/**
 * Date in the given month with the given day, clamped to the month's last day.
 * e.g. (2026-02, 31) -> 2026-02-28.
 */
export function clampedDate(month: MonthKey, day: number): ISODate {
  const dim = daysInMonth(month);
  return `${month}-${String(Math.min(day, dim)).padStart(2, '0')}`;
}

/** Number of days in [from, to] inclusive that fall inside the month. */
export function overlapDaysInMonth(from: ISODate, to: ISODate, month: MonthKey): number {
  const s = from > monthStart(month) ? from : monthStart(month);
  const e = to < monthEnd(month) ? to : monthEnd(month);
  if (s > e) return 0;
  return diffDays(s, e) + 1;
}

/** Months (YYYY-MM) touched by the inclusive range [from, to]. */
export function monthsBetween(from: ISODate, to: ISODate): MonthKey[] {
  const out: MonthKey[] = [];
  let m = monthKey(from);
  const last = monthKey(to);
  while (m <= last) {
    out.push(m);
    m = addMonthsKey(m, 1);
  }
  return out;
}

export function startOfWeekISO(iso: ISODate): ISODate {
  // Week starts Monday.
  const x = dayjs(iso);
  const dow = (x.day() + 6) % 7;
  return x.subtract(dow, 'day').format(ISO_FMT);
}

/** "8 seconds ago", "3 days ago" from an ISO timestamp. */
export function fromNow(timestamp: string | null | undefined): string {
  if (!timestamp) return '';
  const x = dayjs(timestamp);
  return x.isValid() ? x.fromNow() : '';
}

/** "05/12/2026 · 10:43 AM" for an ISO timestamp. */
export function formatDateTime(timestamp: string): string {
  return dayjs(timestamp).format('DD/MM/YYYY · hh:mm A');
}

/** "10:43 AM" for an ISO timestamp. */
export function formatTime(timestamp: string): string {
  const x = dayjs(timestamp);
  return x.isValid() ? x.format('hh:mm A') : '';
}
