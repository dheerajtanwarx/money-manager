import { diffDays, type ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';

/**
 * Khatabook-style party ledger.
 *  - "gave": I gave money/goods to the party  -> they owe me more.
 *  - "got":  I got money from the party       -> they owe me less.
 * balance = Σ gave − Σ got.  > 0 => "You'll get", < 0 => "You'll give", 0 => settled.
 */
export type EntryKind = 'gave' | 'got';
export interface LedgerEntry { kind: EntryKind; amount: Paise; date: ISODate; is_interest?: number | boolean }
export interface InterestTerms { rate: number; period: 'month' | 'year'; from: ISODate | null }

const signed = (e: LedgerEntry): Paise => (e.kind === 'gave' ? e.amount : -e.amount);

export function partyBalance(entries: readonly LedgerEntry[]): Paise {
  return entries.reduce((s, e) => s + signed(e), 0);
}

/** Running balance after each entry, in date order (stable for same-day entries). */
export function withRunningBalance<T extends LedgerEntry>(entries: readonly T[]): (T & { running: Paise })[] {
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let run = 0;
  return sorted.map((e) => { run += signed(e); return { ...e, running: run }; });
}

export type BalanceStatus = 'get' | 'give' | 'settled';
export function balanceStatus(balance: Paise): BalanceStatus {
  return balance > 0 ? 'get' : balance < 0 ? 'give' : 'settled';
}

/** Daily rate as a fraction: "2% per month" uses a 30-day month; "% per year" uses 365 days. */
export function dailyRate(t: InterestTerms): number {
  return t.rate / 100 / (t.period === 'month' ? 30 : 365);
}

/**
 * Simple interest accrued up to `asOf` (exclusive of the asOf day itself being counted twice).
 * Interest is calculated on the principal balance only (entries marked is_interest are excluded,
 * so there is no interest on interest). Payments reduce the balance interest is charged on from
 * their date onwards. Sign follows the balance: positive = the party owes me interest.
 */
export function accruedInterest(entries: readonly LedgerEntry[], terms: InterestTerms, asOf: ISODate): Paise {
  if (!terms.rate || terms.rate <= 0) return 0;
  const principal = entries.filter((e) => !e.is_interest).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (principal.length === 0) return 0;
  const start = terms.from ?? principal[0]!.date;
  const r = dailyRate(terms);

  let balance = 0;
  let total = 0;
  // Balance carried into the start date.
  let i = 0;
  while (i < principal.length && principal[i]!.date <= start) { balance += signed(principal[i]!); i++; }
  let cursor = start;
  for (; i < principal.length && principal[i]!.date <= asOf; i++) {
    const e = principal[i]!;
    total += balance * r * diffDays(cursor, e.date);
    balance += signed(e);
    cursor = e.date;
  }
  if (asOf > cursor) total += balance * r * diffDays(cursor, asOf);
  return Math.round(total);
}

/** Interest already added to the ledger as interest entries (signed like the balance). */
export function postedInterest(entries: readonly LedgerEntry[]): Paise {
  return entries.filter((e) => e.is_interest).reduce((s, e) => s + signed(e), 0);
}

/** Interest accrued but not yet added to the ledger. */
export function pendingInterest(entries: readonly LedgerEntry[], terms: InterestTerms, asOf: ISODate): Paise {
  return accruedInterest(entries, terms, asOf) - postedInterest(entries);
}

/**
 * Entry that brings the balance to zero ("Mark as received" / "Repayment completed").
 * Returns null if already settled.
 */
export function settlementEntry(balance: Paise, date: ISODate): LedgerEntry | null {
  if (balance === 0) return null;
  return { kind: balance > 0 ? 'got' : 'gave', amount: Math.abs(balance), date };
}

/** Indian mobile number for WhatsApp links: digits only, prefixed with 91 when it is a 10-digit number. */
export function whatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 10 ? digits : null;
}
