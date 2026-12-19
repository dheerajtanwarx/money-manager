import { categoryShares, monthlyTrend, niceMax, presetRange, toCsv, totalsByScope, type LedgerLike } from '../logic.ts';

const row = (date: string, direction: 'income' | 'expense', amount: number, category = 'X', scope: 'home' | 'business' = 'home'): LedgerLike => ({ date, direction, amount, category, scope });

describe('ranges', () => {
  test('presets', () => {
    const c = { from: '2026-01-01', to: '2026-01-31' };
    expect(presetRange('month', '2026-12-03', c)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('lastMonth', '2026-12-03', c)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('lastMonth', '2027-01-10', c)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('week', '2026-12-03', c)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(presetRange('year', '2026-12-03', c)).toEqual({ from: '2026-01-01', to: '2026-12-31' });
    expect(presetRange('custom', '2026-12-03', { from: '2026-02-10', to: '2026-01-01' })).toEqual({ from: '2026-01-01', to: '2026-02-10' });
  });
});

describe('categoryShares', () => {
  test('largest first, percentages of total', () => {
    const s = categoryShares([row('2026-12-01', 'expense', 300, 'Milk'), row('2026-12-02', 'expense', 100, 'Gas'), row('2026-12-02', 'expense', 600, 'Milk'), row('2026-12-02', 'income', 999, 'Sale')], 'expense');
    expect(s).toEqual([{ name: 'Milk', amount: 900, pct: 90 }, { name: 'Gas', amount: 100, pct: 10 }]);
  });
  test('folds the tail into Other beyond maxParts', () => {
    const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((c, i) => row('2026-12-01', 'expense', 700 - i * 100, c));
    const s = categoryShares(rows, 'expense', 5);
    expect(s.map((x) => x.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'Other']);
    expect(s[5]!.amount).toBe(200 + 100);
    expect(s.reduce((a, b) => a + b.pct, 0)).toBeCloseTo(100);
  });
  test('exactly maxParts+1 categories are all shown (no pointless Other)', () => {
    const rows = ['A', 'B', 'C', 'D', 'E', 'F'].map((c) => row('2026-12-01', 'expense', 100, c));
    expect(categoryShares(rows, 'expense', 5)).toHaveLength(6);
    expect(categoryShares(rows, 'expense', 5).some((x) => x.name === 'Other')).toBe(false);
  });
  test('merges into an existing "Other" category', () => {
    const rows = ['A', 'B', 'Other', 'D', 'E', 'F', 'G'].map((c) => row('2026-12-01', 'expense', 100, c));
    const s = categoryShares(rows, 'expense', 5);
    expect(s.filter((x) => x.name === 'Other')).toHaveLength(1);
    expect(s.reduce((a, b) => a + b.amount, 0)).toBe(700);
  });
  test('empty', () => expect(categoryShares([], 'expense')).toEqual([]));
});

describe('monthlyTrend', () => {
  test('fills missing months with zero, oldest first, crosses year', () => {
    const t = monthlyTrend([row('2026-12-05', 'income', 500), row('2026-12-06', 'expense', 200), row('2026-10-01', 'expense', 50), row('2027-02-01', 'income', 1)], '2027-01', 4);
    expect(t.map((x) => x.month)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01']);
    expect(t.map((x) => [x.income, x.expense, x.net])).toEqual([[0, 50, -50], [0, 0, 0], [500, 200, 300], [0, 0, 0]]);
  });
});

describe('totalsByScope', () => {
  test('home and business separately plus all', () => {
    const t = totalsByScope([row('d', 'income', 1000, 'Sale', 'business'), row('d', 'expense', 300, 'Milk', 'business'), row('d', 'expense', 200, 'Gas', 'home')]);
    expect(t.business).toEqual({ income: 1000, expense: 300, net: 700 });
    expect(t.home).toEqual({ income: 0, expense: 200, net: -200 });
    expect(t.all).toEqual({ income: 1000, expense: 500, net: 500 });
  });
});

describe('helpers', () => {
  test('niceMax', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(87)).toBe(100);
    expect(niceMax(1234)).toBe(2000);
    expect(niceMax(2400)).toBe(2500);
    expect(niceMax(4100)).toBe(5000);
  });
  test('CSV escaping', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], [1, null]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n1,\r\n');
  });
});
