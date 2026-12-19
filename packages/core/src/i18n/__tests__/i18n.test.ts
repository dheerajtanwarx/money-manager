import { en } from '../en.ts';
import { hi } from '../hi.ts';
import { catName, getLanguage, setLanguage, t } from '..';
import { monthLabel } from '../../features/workers/format.ts';

type Tree = { [k: string]: string | Tree };
function flatten(o: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === 'string') out[prefix + k] = v;
    else Object.assign(out, flatten(v, `${prefix}${k}.`));
  }
  return out;
}
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

afterEach(() => setLanguage('en'));

describe('Hindi strings', () => {
  const E = flatten(en as unknown as Tree);
  const H = flatten(hi as unknown as Tree);
  test('same keys as English', () => expect(Object.keys(H).sort()).toEqual(Object.keys(E).sort()));
  test('nothing left empty', () => expect(Object.entries(H).filter(([, v]) => !v.trim())).toEqual([]));
  test('same {placeholders} as English, so amounts and names always appear', () => {
    const bad = Object.keys(E).filter((k) => JSON.stringify(placeholders(E[k]!)) !== JSON.stringify(placeholders(H[k] ?? '')));
    expect(bad).toEqual([]);
  });
  test('same number of family relations', () => {
    expect(hi.family.relations.split(',')).toHaveLength(en.family.relations.split(',').length);
  });
});

describe('switching language', () => {
  test('t, month names and category names follow the language', () => {
    setLanguage('hi');
    expect(getLanguage()).toBe('hi');
    expect(t('status.overdue')).toBe('देर हो गई');
    expect(t('staff.paidOf' as never, {})).toBe('staff.paidOf');
    expect(t('emi.paidOf', { paid: 3, total: 24 })).toBe('24 में से 3 EMI चुकाईं');
    expect(catName('Milk')).toBe('दूध');
    expect(catName('My own category')).toBe('My own category');
    expect(monthLabel('2026-12')).toBe('दिसम्बर 2026');
    setLanguage('en');
    expect(t('status.overdue')).toBe('Overdue');
    expect(monthLabel('2026-12')).toBe('December 2026');
  });
  test('unknown language falls back to English', () => {
    setLanguage('fr');
    expect(getLanguage()).toBe('en');
  });
  test('a placeholder used twice is filled both times', () => {
    expect(t('rent.chargeNote', { from: 'A', to: 'B' })).toBe('Rent A – B');
  });
});
