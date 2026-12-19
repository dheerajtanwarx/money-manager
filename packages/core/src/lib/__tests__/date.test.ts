import { clampedDate, daysInMonth, diffDays, formatDate, monthsBetween, overlapDaysInMonth, parseDisplayDate, startOfWeekISO } from '../date.ts';

describe('date', () => {
  test('display format round-trip', () => {
    expect(formatDate('2026-12-05')).toBe('05/12/2026');
    expect(parseDisplayDate('05/12/2026')).toBe('2026-12-05');
    expect(parseDisplayDate('31/02/2026')).toBeNull();
  });

  test('days in month incl. leap years', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-12')).toBe(31);
    expect(daysInMonth('2026-04')).toBe(30);
  });

  test('clampedDate handles due day 31 in short months', () => {
    expect(clampedDate('2026-02', 31)).toBe('2026-02-28');
    expect(clampedDate('2028-02', 30)).toBe('2028-02-29');
    expect(clampedDate('2026-04', 31)).toBe('2026-04-30');
    expect(clampedDate('2026-05', 5)).toBe('2026-05-05');
  });

  test('overlap and month ranges', () => {
    expect(overlapDaysInMonth('2026-01-30', '2026-02-02', '2026-01')).toBe(2);
    expect(overlapDaysInMonth('2026-01-30', '2026-02-02', '2026-02')).toBe(2);
    expect(overlapDaysInMonth('2026-01-30', '2026-02-02', '2026-03')).toBe(0);
    expect(monthsBetween('2026-11-20', '2027-01-03')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(diffDays('2026-12-05', '2026-12-12')).toBe(7);
  });

  test('week starts Monday', () => {
    expect(startOfWeekISO('2026-12-03')).toBe('2026-11-30'); // Thu -> Mon
    expect(startOfWeekISO('2026-12-06')).toBe('2026-11-30'); // Sun -> Mon
  });
});
