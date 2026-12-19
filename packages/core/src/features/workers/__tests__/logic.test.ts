import {
  absentRange, autoAbsentDays, balanceDue, employedDays, grossEarned, leaveDeductionTotal, monthLedger, workerLedger,
  type LeaveRec, type PaymentRec, type WorkerTerms,
} from '../logic.ts';

const R = (rupees: number) => rupees * 100;
const monthly = (salary: number, joining = '2026-01-01', leaving: string | null = null): WorkerTerms =>
  ({ salary_type: 'monthly', salary_amount: R(salary), joining_date: joining, leaving_date: leaving });
const leave = (from: string, to: string, days?: number, manual?: number): LeaveRec =>
  ({ from_date: from, to_date: to, days: days ?? autoAbsentDays(from, to), deduction_amount: manual ?? 0, is_manual: manual !== undefined });
const pay = (amount: number, date: string, kind: PaymentRec['kind'] = 'partial', period_month: string | null = null): PaymentRec =>
  ({ amount: R(amount), date, kind, period_month });
const END = '2027-12-31';

describe('leave days (your rule)', () => {
  test('leaves on 05/12, returns 12/12 -> 6 days absent (06–11)', () => {
    expect(autoAbsentDays('2026-12-05', '2026-12-12')).toBe(6);
    expect(absentRange({ from_date: '2026-12-05', days: 6 })).toEqual({ start: '2026-12-06', end: '2026-12-11' });
  });
  test('back next day = 0 days; same day = 0', () => {
    expect(autoAbsentDays('2026-12-05', '2026-12-06')).toBe(0);
    expect(autoAbsentDays('2026-12-05', '2026-12-05')).toBe(0);
  });
  test('edited day count starts the day after leaving', () => {
    expect(absentRange({ from_date: '2026-12-05', days: 3 })).toEqual({ start: '2026-12-06', end: '2026-12-08' });
  });
});

describe('monthly salary deduction', () => {
  test('₹15,000 in December (31 days), 6 days absent = ₹2,903.23', () => {
    const w = monthly(15000);
    const m = monthLedger(w, [leave('2026-12-05', '2026-12-12')], [], '2026-12', 0, END);
    expect(m.absentDays).toBe(6);
    expect(m.deduction).toBe(290323);
    expect(m.gross).toBe(R(15000));
    expect(m.closing).toBe(R(15000) - 290323);
  });
  test('leave spanning two months uses each month\'s own rate (Jan ÷31, Feb ÷28)', () => {
    const w = monthly(14000);
    const l = [leave('2026-01-30', '2026-02-03')]; // absent 31/01, 01/02, 02/02
    expect(monthLedger(w, l, [], '2026-01', 0, END).deduction).toBe(Math.round(R(14000) / 31));
    expect(monthLedger(w, l, [], '2026-02', 0, END).deduction).toBe(R(1000)); // 14000/28*2
    expect(leaveDeductionTotal(w, l[0]!).byMonth.map((x) => x.days)).toEqual([1, 2]);
  });
  test('February in a leap year divides by 29', () => {
    const w = monthly(29000, '2028-01-01');
    expect(monthLedger(w, [leave('2028-02-09', '2028-02-11')], [], '2028-02', 0, '2028-12-31').deduction).toBe(R(1000));
  });
  test('30-day month', () => {
    const w = monthly(30000);
    expect(monthLedger(w, [leave('2026-04-01', '2026-04-04')], [], '2026-04', 0, END).deduction).toBe(R(2000));
  });
  test('manual deduction overrides and is split by days across months', () => {
    const w = monthly(14000);
    const l = [leave('2026-01-30', '2026-02-03', 3, R(900))];
    expect(monthLedger(w, l, [], '2026-01', 0, END).deduction).toBe(R(300));
    expect(monthLedger(w, l, [], '2026-02', 0, END).deduction).toBe(R(600));
  });
  test('deduction never exceeds that month\'s earnings', () => {
    const w = monthly(3100, '2026-12-25'); // worked 25–31 = 7 days = ₹700
    const m = monthLedger(w, [leave('2026-12-25', '2026-12-31', 5, R(5000))], [], '2026-12', 0, END);
    expect(m.gross).toBe(R(700));
    expect(m.deduction).toBe(R(700));
  });
});

describe('pro-rata, daily wage, per-job', () => {
  test('joined 16/12 on ₹15,500 -> 16 of 31 days', () => {
    const w = monthly(15500, '2026-12-16');
    expect(employedDays(w, '2026-12', END)).toBe(16);
    expect(grossEarned(w, '2026-12', END)).toBe(R(8000));
  });
  test('left on 10/03 -> 10 days', () => {
    expect(grossEarned(monthly(31000, '2026-01-01', '2026-03-10'), '2026-03', END)).toBe(R(10000));
  });
  test('daily wage ₹500, 31-day month, 2 days absent', () => {
    const w: WorkerTerms = { salary_type: 'daily', salary_amount: R(500), joining_date: '2026-01-01', leaving_date: null };
    const m = monthLedger(w, [leave('2026-12-09', '2026-12-12')], [], '2026-12', 0, END);
    expect(m.gross).toBe(R(15500));
    expect(m.deduction).toBe(R(1000));
    expect(m.closing).toBe(R(14500));
  });
  test('per-job is earned once, in the joining month, no deduction', () => {
    const w: WorkerTerms = { salary_type: 'per_job', salary_amount: R(2500), joining_date: '2026-12-03', leaving_date: null };
    expect(grossEarned(w, '2026-12', END)).toBe(R(2500));
    expect(grossEarned(w, '2027-01', END)).toBe(0);
    expect(monthLedger(w, [leave('2026-12-05', '2026-12-08')], [], '2026-12', 0, END).deduction).toBe(0);
  });
});

describe('ledger & carry-forward', () => {
  test('unpaid balance carries forward; advance goes negative', () => {
    const w = monthly(10000, '2026-11-01');
    const rows = workerLedger(w, [], [pay(6000, '2026-11-30'), pay(15000, '2026-12-05', 'advance')], '2026-12-31');
    expect(rows.map((r) => r.month)).toEqual(['2026-11', '2026-12']);
    expect(rows[0]!.closing).toBe(R(4000));
    expect(rows[1]!.opening).toBe(R(4000));
    expect(rows[1]!.closing).toBe(R(-1000)); // 4000 + 10000 - 15000
  });
  test('payment on 02/12 for November counts in November', () => {
    const w = monthly(10000, '2026-11-01');
    const rows = workerLedger(w, [], [pay(10000, '2026-12-02', 'full', '2026-11')], '2026-12-31');
    expect(rows[0]!.closing).toBe(0);
    expect(rows[1]!.paid).toBe(0);
  });
  test('bonus does not reduce what is owed', () => {
    const w = monthly(10000, '2026-12-01');
    const m = monthLedger(w, [], [pay(1000, '2026-12-20', 'bonus')], '2026-12', 0, END);
    expect(m.bonus).toBe(R(1000));
    expect(m.closing).toBe(R(10000));
  });
  test('current month accrues only up to today', () => {
    const w = monthly(31000, '2026-12-01');
    expect(balanceDue(w, [], [pay(1000, '2026-12-01', 'advance')], '2026-12-10')).toBe(R(9000));
    // leave days after today are not deducted yet
    expect(monthLedger(w, [leave('2026-12-08', '2026-12-15')], [], '2026-12', 0, '2026-12-10').absentDays).toBe(2);
  });
});
