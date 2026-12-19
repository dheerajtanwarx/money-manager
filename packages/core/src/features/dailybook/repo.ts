import { getDb } from '../../db/adapter.ts';
import type { LedgerRow } from '../../db/types.ts';
import type { ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';

export interface DayBook {
  rows: LedgerRow[];
  dayIn: Paise;
  dayOut: Paise;
  /** Opening balance + all income − all expense up to and including this day. */
  closingBalance: Paise;
  /** Balance at the start of this day. */
  openingBalance: Paise;
}

export async function loadDay(date: ISODate, openingBalance: Paise): Promise<DayBook> {
  const db = await getDb();
  const rows = await db.getAllAsync<LedgerRow>('SELECT * FROM v_ledger WHERE date = ? ORDER BY sort_key DESC', date);
  const before = await db.getFirstAsync<{ net: number | null }>(
    `SELECT SUM(CASE direction WHEN 'income' THEN amount ELSE -amount END) AS net FROM v_ledger WHERE date < ?`, date);
  let dayIn = 0;
  let dayOut = 0;
  for (const r of rows) {
    if (r.direction === 'income') dayIn += r.amount;
    else dayOut += r.amount;
  }
  const start = openingBalance + (before?.net ?? 0);
  return { rows, dayIn, dayOut, openingBalance: start, closingBalance: start + dayIn - dayOut };
}
