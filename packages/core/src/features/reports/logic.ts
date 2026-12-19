import { addDays, addMonthsKey, monthEnd, monthKey, monthStart, startOfWeekISO, type ISODate, type MonthKey } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';

export type RangePreset = 'today' | 'week' | 'month' | 'lastMonth' | 'year' | 'custom';

export function presetRange(p: RangePreset, today: ISODate, custom: { from: ISODate; to: ISODate }): { from: ISODate; to: ISODate } {
  const m = monthKey(today);
  switch (p) {
    case 'today': return { from: today, to: today };
    case 'week': return { from: startOfWeekISO(today), to: addDays(startOfWeekISO(today), 6) };
    case 'month': return { from: monthStart(m), to: monthEnd(m) };
    case 'lastMonth': { const lm = addMonthsKey(m, -1); return { from: monthStart(lm), to: monthEnd(lm) }; }
    case 'year': return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    default: return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
  }
}

export interface LedgerLike { date: ISODate; direction: 'income' | 'expense'; scope: 'home' | 'business'; amount: Paise; category: string }

export interface Share { name: string; amount: Paise; pct: number }

/**
 * Category split, largest first. Categories beyond `maxParts` fold into "Other" so the chart never
 * needs more than maxParts+1 colours. Percentages are of the total and add up to 100 (±rounding).
 */
export function categoryShares(rows: readonly LedgerLike[], direction: 'income' | 'expense', maxParts = 5, otherLabel = 'Other'): Share[] {
  const map = new Map<string, Paise>();
  for (const r of rows) if (r.direction === direction && r.amount > 0) map.set(r.category, (map.get(r.category) ?? 0) + r.amount);
  const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  if (total === 0) return [];
  const head = sorted.slice(0, sorted.length > maxParts + 1 ? maxParts : sorted.length);
  const tail = sorted.slice(head.length);
  const parts = head.map(([name, amount]) => ({ name, amount }));
  if (tail.length) {
    const existingOther = parts.find((p) => p.name === otherLabel);
    const tailSum = tail.reduce((s, [, v]) => s + v, 0);
    if (existingOther) existingOther.amount += tailSum;
    else parts.push({ name: otherLabel, amount: tailSum });
  }
  return parts.map((p) => ({ ...p, pct: (p.amount / total) * 100 }));
}

export interface MonthPoint { month: MonthKey; income: Paise; expense: Paise; net: Paise }

/** Income and expense per month for `count` months ending with `lastMonth` (oldest first, gaps filled with 0). */
export function monthlyTrend(rows: readonly LedgerLike[], lastMonth: MonthKey, count = 6): MonthPoint[] {
  const months = Array.from({ length: count }, (_, i) => addMonthsKey(lastMonth, i - count + 1));
  return months.map((m) => {
    let income = 0;
    let expense = 0;
    for (const r of rows) {
      if (monthKey(r.date) !== m) continue;
      if (r.direction === 'income') income += r.amount;
      else expense += r.amount;
    }
    return { month: m, income, expense, net: income - expense };
  });
}

export interface ScopeTotals { income: Paise; expense: Paise; net: Paise }

export function totalsByScope(rows: readonly LedgerLike[]): { all: ScopeTotals; home: ScopeTotals; business: ScopeTotals } {
  const mk = (): ScopeTotals => ({ income: 0, expense: 0, net: 0 });
  const out = { all: mk(), home: mk(), business: mk() };
  for (const r of rows) {
    for (const k of ['all', r.scope] as const) {
      if (r.direction === 'income') out[k].income += r.amount;
      else out[k].expense += r.amount;
    }
  }
  for (const k of ['all', 'home', 'business'] as const) out[k].net = out[k].income - out[k].expense;
  return out;
}

/** "Nice" axis maximum (1, 2, 2.5 or 5 × 10^n) at or above `max`. */
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * exp >= max) return m * exp;
  return 10 * exp;
}

/** RFC 4180 CSV: fields with comma, quote or newline are quoted and quotes doubled. */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null)[])[]): string {
  const cell = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
