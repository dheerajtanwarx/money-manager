import { formatINR, toPaise, mulRound } from '../money.ts';

describe('money', () => {
  test('toPaise parses numbers and typed strings', () => {
    expect(toPaise(1250.5)).toBe(125050);
    expect(toPaise('1,00,000')).toBe(10000000);
    expect(toPaise('₹ 99.99')).toBe(9999);
    expect(toPaise('abc')).toBe(0);
    expect(toPaise(0.1 + 0.2)).toBe(30);
  });

  test('formatINR uses Indian grouping', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(99900)).toBe('₹999');
    expect(formatINR(100000)).toBe('₹1,000');
    expect(formatINR(10000000)).toBe('₹1,00,000');
    expect(formatINR(1234567800)).toBe('₹1,23,45,678');
    expect(formatINR(125050)).toBe('₹1,250.50');
    expect(formatINR(-50000)).toBe('-₹500');
    expect(formatINR(50000, { signed: true })).toBe('+₹500');
    expect(formatINR(50000, { showPaise: true, symbol: false })).toBe('500.00');
  });

  test('mulRound rounds to nearest paisa', () => {
    expect(mulRound(1500000, 1 / 31)).toBe(48387);
  });
});
