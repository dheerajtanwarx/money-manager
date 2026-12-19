import { allocateFifo, collectionSummary, currentPeriod, moveOutSettlement, rentPeriods } from '../logic.ts';

const R = (x: number) => x * 100;

describe('rent periods from move-in date', () => {
  test('15/03 move-in -> 15th to 14th, due on the 15th', () => {
    const p = rentPeriods('2026-03-15', null, R(2000), '2026-05-20');
    expect(p.map((x) => [x.start, x.end])).toEqual([['2026-03-15', '2026-04-14'], ['2026-04-15', '2026-05-14'], ['2026-05-15', '2026-06-14']]);
    expect(p.every((x) => x.amount === R(2000) && x.due === x.start)).toBe(true);
  });
  test('a period is charged only once it has started', () => {
    expect(rentPeriods('2026-03-15', null, R(2000), '2026-04-14')).toHaveLength(1);
    expect(rentPeriods('2026-03-15', null, R(2000), '2026-04-15')).toHaveLength(2);
  });
  test('move-in on the 31st uses month-end in short months', () => {
    const p = rentPeriods('2026-01-31', null, R(3000), '2026-04-30');
    expect(p.map((x) => x.start)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(p[0]!.end).toBe('2026-02-27');
    expect(p[1]!.end).toBe('2026-03-30');
  });
  test('leap-year February', () => {
    expect(rentPeriods('2028-01-30', null, 1, '2028-03-01').map((x) => x.start)).toEqual(['2028-01-30', '2028-02-29']);
  });
  test('move-out mid-period pro-rates by days', () => {
    // period 15/04–14/05 = 30 days; out on 24/04 = 10 days -> 2000 × 10/30
    const p = rentPeriods('2026-03-15', '2026-04-24', R(2000), '2026-12-31');
    expect(p).toHaveLength(2);
    expect(p[1]).toMatchObject({ start: '2026-04-15', end: '2026-04-24', amount: Math.round(R(2000) / 3), prorated: true });
  });
  test('move-out on the last day of a period is a full month, no extra period', () => {
    const p = rentPeriods('2026-03-15', '2026-04-14', R(2000), '2026-12-31');
    expect(p).toHaveLength(1);
    expect(p[0]!.amount).toBe(R(2000));
  });
  test('current period and "completed on" date', () => {
    expect(currentPeriod('2026-03-15', '2026-12-03')).toEqual({ start: '2026-11-15', end: '2026-12-14' });
    expect(currentPeriod('2026-03-15', '2026-12-15')).toEqual({ start: '2026-12-15', end: '2027-01-14' });
  });
});

describe('rent status with carry-forward (oldest dues first)', () => {
  const charges = [
    { id: 'a', date: '2026-10-15', amount: R(2000) },
    { id: 'b', date: '2026-11-15', amount: R(2000) },
    { id: 'c', date: '2026-12-01', amount: R(2000) },
  ];
  test('partial payment carries the shortfall forward', () => {
    const s = allocateFifo(charges, R(3000), '2026-12-03', 3);
    expect(s.map((x) => [x.paid, x.balance, x.status])).toEqual([
      [R(2000), 0, 'paid'], [R(1000), R(1000), 'overdue'], [0, R(2000), 'due'],
    ]);
  });
  test('partial within grace days', () => {
    const s = allocateFifo([{ id: 'x', date: '2026-12-01', amount: R(2000) }], R(500), '2026-12-03', 3);
    expect(s[0]!.status).toBe('partial');
  });
  test('overdue only after the grace days', () => {
    expect(allocateFifo([{ id: 'x', date: '2026-12-01', amount: 1 }], 0, '2026-12-04', 3)[0]!.status).toBe('due');
    expect(allocateFifo([{ id: 'x', date: '2026-12-01', amount: 1 }], 0, '2026-12-05', 3)[0]!.status).toBe('overdue');
  });
  test('advance payment covers future charges', () => {
    const s = allocateFifo(charges, R(7000), '2026-12-03', 3);
    expect(s.every((x) => x.status === 'paid')).toBe(true);
  });
  test('monthly expected vs collected vs pending', () => {
    const s = allocateFifo(charges, R(3000), '2026-12-03', 3);
    expect(collectionSummary(s, '2026-11-01', '2026-11-30')).toEqual({ expected: R(2000), collected: R(1000), pending: R(1000) });
  });
});

describe('move-out', () => {
  test('deposit clears dues, rest refunded', () => {
    expect(moveOutSettlement(R(1500), R(5000))).toEqual({ pendingDues: R(1500), deposit: R(5000), adjusted: R(1500), refund: R(3500), stillOwed: 0 });
  });
  test('dues larger than deposit', () => {
    expect(moveOutSettlement(R(8000), R(5000))).toMatchObject({ adjusted: R(5000), refund: 0, stillOwed: R(3000) });
  });
  test('no dues / not using deposit', () => {
    expect(moveOutSettlement(0, R(5000))).toMatchObject({ refund: R(5000), stillOwed: 0 });
    expect(moveOutSettlement(R(1000), R(5000), false)).toMatchObject({ adjusted: 0, refund: R(5000), stillOwed: R(1000) });
  });
});
