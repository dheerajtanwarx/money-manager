import { allocatePayment, buildSchedule, calcEmi, installmentStatus, loanSummary, principalOutstanding, reminderDates, type InstallmentState } from '../logic.ts';

describe('EMI schedule', () => {
  test('monthly dates from first EMI', () => {
    const s = buildSchedule({ emi_amount: 500000, start_date: '2026-01-05', due_day: 5, tenure: 3 });
    expect(s.map((x) => x.due_date)).toEqual(['2026-01-05', '2026-02-05', '2026-03-05']);
    expect(s.map((x) => x.seq)).toEqual([1, 2, 3]);
  });
  test('due day 31 clamps in short months and returns to 31 after', () => {
    const s = buildSchedule({ emi_amount: 1, start_date: '2026-01-31', due_day: 31, tenure: 5 });
    expect(s.map((x) => x.due_date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });
  test('leap year February', () => {
    const s = buildSchedule({ emi_amount: 1, start_date: '2028-01-30', due_day: 30, tenure: 2 });
    expect(s[1]!.due_date).toBe('2028-02-29');
  });
  test('crosses the year', () => {
    const s = buildSchedule({ emi_amount: 1, start_date: '2026-11-10', due_day: 10, tenure: 3 });
    expect(s.map((x) => x.due_date)).toEqual(['2026-11-10', '2026-12-10', '2027-01-10']);
  });
});

describe('status', () => {
  const i = { due_date: '2026-12-10', amount: 500000 };
  test('paid / overdue / due / upcoming', () => {
    expect(installmentStatus(i, 500000, '2026-12-20')).toBe('paid');
    expect(installmentStatus(i, 0, '2026-12-11')).toBe('overdue');
    expect(installmentStatus(i, 200000, '2026-12-11')).toBe('overdue'); // part paid but late
    expect(installmentStatus(i, 0, '2026-12-10')).toBe('due'); // due today
    expect(installmentStatus(i, 0, '2026-12-03')).toBe('due'); // 7 days away
    expect(installmentStatus(i, 0, '2026-12-02')).toBe('upcoming');
    expect(installmentStatus(i, 100, '2026-11-01')).toBe('due'); // part paid early
  });
});

const st = (seq: number, due: string, amount: number, paid: number, today = '2026-12-15'): InstallmentState => ({
  id: 'i' + seq, seq, due_date: due, amount, paid, balance: Math.max(0, amount - paid),
  status: installmentStatus({ due_date: due, amount }, paid, today), lastPaidDate: paid ? due : null,
});

describe('summary', () => {
  test('paid vs remaining, outstanding, overdue, closing date', () => {
    const items = [st(1, '2026-10-10', 1000, 1000), st(2, '2026-11-10', 1000, 400), st(3, '2026-12-10', 1000, 0), st(4, '2027-01-10', 1000, 0)];
    const s = loanSummary(items);
    expect(s.totalPayable).toBe(4000);
    expect(s.totalPaid).toBe(1400);
    expect(s.outstanding).toBe(2600);
    expect(s.paidCount).toBe(1);
    expect(s.remainingCount).toBe(3);
    expect(s.overdueCount).toBe(2);
    expect(s.overdueAmount).toBe(1600);
    expect(s.next?.seq).toBe(2);
    expect(s.expectedClosing).toBe('2027-01-10');
    expect(s.closed).toBe(false);
  });
  test('fully paid loan is closed on the last payment date', () => {
    const s = loanSummary([st(1, '2026-10-10', 1000, 1000), st(2, '2026-11-10', 1000, 1000)]);
    expect(s.closed).toBe(true);
    expect(s.expectedClosing).toBe('2026-11-10');
    expect(s.next).toBeNull();
  });
});

describe('allocatePayment', () => {
  const items = [{ id: 'a', seq: 1, balance: 0 }, { id: 'b', seq: 2, balance: 600 }, { id: 'c', seq: 3, balance: 1000 }];
  test('part payment stays on one instalment', () => {
    expect(allocatePayment(items, 300, 2)).toEqual([{ installment_id: 'b', amount: 300 }]);
  });
  test('extra spills into the next instalment', () => {
    expect(allocatePayment(items, 1000, 2)).toEqual([{ installment_id: 'b', amount: 600 }, { installment_id: 'c', amount: 400 }]);
  });
  test('more than everything goes on the last one', () => {
    expect(allocatePayment(items, 2000, 2)).toEqual([{ installment_id: 'b', amount: 600 }, { installment_id: 'c', amount: 1400 }]);
  });
});

describe('interest maths', () => {
  test('EMI for ₹1,00,000 at 12% for 12 months ≈ ₹8,884.88', () => {
    expect(calcEmi(10000000, 12, 12)).toBe(888488);
    expect(calcEmi(1200000, 0, 12)).toBe(100000);
  });
  test('principal outstanding goes to ~0 after all EMIs', () => {
    expect(principalOutstanding(10000000, 12, 888488, 12)).toBeLessThan(100);
    expect(principalOutstanding(10000000, 12, 888488, 1)).toBe(10000000 + 100000 - 888488);
  });
});

describe('reminderDates', () => {
  test('3 days before and on the day', () => {
    expect(reminderDates('2026-12-10', 3, '2026-12-01')).toEqual(['2026-12-07', '2026-12-10']);
  });
  test('skips past dates; month boundary', () => {
    expect(reminderDates('2026-12-10', 3, '2026-12-08')).toEqual(['2026-12-10']);
    expect(reminderDates('2027-03-02', 3, '2027-01-01')).toEqual(['2027-02-27', '2027-03-02']);
  });
});
