import { accruedInterest, balanceStatus, partyBalance, pendingInterest, settlementEntry, whatsappNumber, withRunningBalance, type LedgerEntry } from '../logic.ts';

const gave = (amount: number, date: string, is_interest = false): LedgerEntry => ({ kind: 'gave', amount, date, is_interest });
const got = (amount: number, date: string, is_interest = false): LedgerEntry => ({ kind: 'got', amount, date, is_interest });

describe('party balance', () => {
  test('gave − got, with status', () => {
    const e = [gave(1000000, '2026-01-01'), got(300000, '2026-01-10')];
    expect(partyBalance(e)).toBe(700000);
    expect(balanceStatus(700000)).toBe('get');
    expect(balanceStatus(-1)).toBe('give');
    expect(balanceStatus(0)).toBe('settled');
  });
  test('running balance in date order', () => {
    const r = withRunningBalance([got(200, '2026-01-05'), gave(1000, '2026-01-01'), gave(500, '2026-01-09')]);
    expect(r.map((x) => x.running)).toEqual([1000, 800, 1300]);
  });
  test('settlement entry zeroes the balance', () => {
    expect(settlementEntry(700000, '2026-02-01')).toEqual({ kind: 'got', amount: 700000, date: '2026-02-01' });
    expect(settlementEntry(-5000, '2026-02-01')).toEqual({ kind: 'gave', amount: 5000, date: '2026-02-01' });
    expect(settlementEntry(0, '2026-02-01')).toBeNull();
  });
});

describe('simple interest', () => {
  const tenK = 1000000; // ₹10,000 in paise
  test('2% per month for 30 days on ₹10,000 = ₹200', () => {
    expect(accruedInterest([gave(tenK, '2026-01-01')], { rate: 2, period: 'month', from: null }, '2026-01-31')).toBe(20000);
  });
  test('24% per year for 30 days = ₹197.26', () => {
    expect(accruedInterest([gave(tenK, '2026-01-01')], { rate: 24, period: 'year', from: null }, '2026-01-31')).toBe(19726);
  });
  test('part repayment reduces the interest base from its date', () => {
    const e = [gave(tenK, '2026-01-01'), got(500000, '2026-01-16')];
    // 15 days on 10,000 + 15 days on 5,000 at 2%/month = 100 + 50
    expect(accruedInterest(e, { rate: 2, period: 'month', from: null }, '2026-01-31')).toBe(15000);
  });
  test('money I borrowed gives negative (I owe) interest', () => {
    expect(accruedInterest([got(tenK, '2026-01-01')], { rate: 2, period: 'month', from: null }, '2026-01-31')).toBe(-20000);
  });
  test('interest starts from the chosen date', () => {
    expect(accruedInterest([gave(tenK, '2026-01-01')], { rate: 2, period: 'month', from: '2026-01-16' }, '2026-01-31')).toBe(10000);
  });
  test('February (28 days) counts actual days', () => {
    expect(accruedInterest([gave(tenK, '2026-02-01')], { rate: 3, period: 'month', from: null }, '2026-03-01')).toBe(28000);
  });
  test('no interest on interest, and posted interest is subtracted from pending', () => {
    const e = [gave(tenK, '2026-01-01'), gave(20000, '2026-01-31', true)];
    const terms = { rate: 2, period: 'month' as const, from: null };
    expect(accruedInterest(e, terms, '2026-03-02')).toBe(40000);
    expect(pendingInterest(e, terms, '2026-03-02')).toBe(20000);
  });
  test('zero rate', () => {
    expect(accruedInterest([gave(tenK, '2026-01-01')], { rate: 0, period: 'month', from: null }, '2026-12-31')).toBe(0);
  });
  test('settled-on-the-same-day after repayment stops interest', () => {
    const e = [gave(tenK, '2026-01-01'), got(tenK, '2026-01-11')];
    expect(accruedInterest(e, { rate: 3, period: 'month', from: null }, '2026-03-01')).toBe(10000);
  });
});

describe('whatsappNumber', () => {
  test('normalises Indian numbers', () => {
    expect(whatsappNumber('98290 12345')).toBe('919829012345');
    expect(whatsappNumber('+91-98290-12345')).toBe('919829012345');
    expect(whatsappNumber('09829012345')).toBe('919829012345');
    expect(whatsappNumber('123')).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });
});
