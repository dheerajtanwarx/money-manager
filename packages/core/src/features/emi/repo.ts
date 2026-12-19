import { getDb } from '../../db/adapter.ts';
import type { EmiInstallment, EmiPayment, Loan, PayMode, Scope } from '../../db/types.ts';
import type { ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { newId } from '../../lib/id.ts';
import { allocatePayment, buildSchedule, installmentStatus, loanSummary, type InstallmentState, type LoanSummary } from './logic.ts';

export interface LoanInput {
  name: string; lender: string | null; principal: Paise; emi_amount: Paise; start_date: ISODate; due_day: number;
  tenure: number; interest_rate: number | null; scope: Scope; remind: boolean; note: string | null;
}

export interface LoanDetail { loan: Loan; items: (InstallmentState & { payments: EmiPayment[] })[]; summary: LoanSummary }

export async function loanDetail(id: string, today: ISODate, dueSoonDays: number): Promise<LoanDetail | null> {
  const db = await getDb();
  const loan = await db.getFirstAsync<Loan>('SELECT * FROM loans WHERE id = ?', id);
  if (!loan) return null;
  const inst = await db.getAllAsync<EmiInstallment>('SELECT * FROM emi_installments WHERE loan_id = ? ORDER BY seq', id);
  const pays = await db.getAllAsync<EmiPayment>(
    'SELECT p.* FROM emi_payments p JOIN emi_installments i ON i.id = p.installment_id WHERE i.loan_id = ? ORDER BY p.date, p.id', id);
  const items = inst.map((i) => {
    const payments = pays.filter((p) => p.installment_id === i.id);
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    return {
      id: i.id, seq: i.seq, due_date: i.due_date, amount: i.amount, paid, balance: Math.max(0, i.amount - paid),
      status: installmentStatus(i, paid, today, dueSoonDays), lastPaidDate: payments[payments.length - 1]?.date ?? null, payments,
    };
  });
  return { loan, items, summary: loanSummary(items) };
}

export async function listLoanDetails(today: ISODate, dueSoonDays: number): Promise<LoanDetail[]> {
  const db = await getDb();
  const ids = await db.getAllAsync<{ id: string }>('SELECT id FROM loans ORDER BY name COLLATE NOCASE');
  const out: LoanDetail[] = [];
  for (const { id } of ids) {
    const d = await loanDetail(id, today, dueSoonDays);
    if (d) out.push(d);
  }
  return out;
}

export async function getLoan(id: string): Promise<Loan | null> {
  const db = await getDb();
  return db.getFirstAsync<Loan>('SELECT * FROM loans WHERE id = ?', id);
}

/** Thrown when an edit would remove instalments that already have payments. */
export class ScheduleConflictError extends Error {}

/**
 * Create or update a loan and (re)build its EMI schedule.
 * Existing instalments keep their id (and payments); dates/amounts are updated; extra ones are added;
 * instalments beyond the new tenure are removed only if nothing was paid on them.
 */
export async function saveLoan(input: LoanInput, id?: string): Promise<string> {
  const db = await getDb();
  const lid = id ?? newId();
  const schedule = buildSchedule(input);
  await db.withTransactionAsync(async () => {
    if (id) {
      await db.runAsync(
        `UPDATE loans SET name = ?, lender = ?, principal = ?, emi_amount = ?, start_date = ?, due_day = ?, tenure = ?, interest_rate = ?, scope = ?, remind = ?, note = ? WHERE id = ?`,
        input.name.trim(), input.lender, input.principal, input.emi_amount, input.start_date, input.due_day, input.tenure, input.interest_rate, input.scope, input.remind ? 1 : 0, input.note, id);
    } else {
      await db.runAsync(
        `INSERT INTO loans (id, name, lender, principal, emi_amount, start_date, due_day, tenure, interest_rate, scope, remind, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        lid, input.name.trim(), input.lender, input.principal, input.emi_amount, input.start_date, input.due_day, input.tenure, input.interest_rate, input.scope, input.remind ? 1 : 0, input.note);
    }
    const existing = await db.getAllAsync<{ id: string; seq: number; paid: number }>(
      `SELECT i.id, i.seq, COALESCE((SELECT SUM(amount) FROM emi_payments p WHERE p.installment_id = i.id), 0) AS paid FROM emi_installments i WHERE loan_id = ?`, lid);
    const extra = existing.filter((e) => e.seq > input.tenure);
    if (extra.some((e) => e.paid > 0)) throw new ScheduleConflictError('paid instalments beyond tenure');
    for (const e of extra) await db.runAsync('DELETE FROM emi_installments WHERE id = ?', e.id);
    for (const s of schedule) {
      const ex = existing.find((e) => e.seq === s.seq);
      if (ex) await db.runAsync('UPDATE emi_installments SET due_date = ?, amount = ? WHERE id = ?', s.due_date, s.amount, ex.id);
      // Id from loan + instalment number: the same instalment made on two devices is one row (sync).
      else await db.runAsync('INSERT INTO emi_installments (id, loan_id, seq, due_date, amount) VALUES (?, ?, ?, ?, ?)', `emi_${lid}_${s.seq}`, lid, s.seq, s.due_date, s.amount);
    }
  });
  return lid;
}

export async function deleteLoan(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM notes WHERE linked_type = 'loan' AND linked_id = ?", id);
    await db.runAsync('DELETE FROM loans WHERE id = ?', id);
  });
}

export async function setLoanClosed(id: string, closed: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE loans SET closed = ? WHERE id = ?', closed ? 1 : 0, id);
}

/** Records a payment starting at instalment `fromSeq`; any extra spills to the next instalments. */
export async function payEmi(detail: LoanDetail, fromSeq: number, amount: Paise, date: ISODate, mode: PayMode, note: string | null): Promise<void> {
  const db = await getDb();
  const parts = allocatePayment(detail.items, amount, fromSeq);
  await db.withTransactionAsync(async () => {
    for (const p of parts) {
      await db.runAsync('INSERT INTO emi_payments (id, installment_id, amount, date, mode, note) VALUES (?, ?, ?, ?, ?, ?)', newId(), p.installment_id, p.amount, date, mode, note);
    }
  });
}

export async function deleteEmiPayment(id: string): Promise<EmiPayment | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<EmiPayment>('SELECT * FROM emi_payments WHERE id = ?', id);
  if (row) await db.runAsync('DELETE FROM emi_payments WHERE id = ?', id);
  return row;
}

export async function restoreEmiPayment(p: EmiPayment): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO emi_payments (id, installment_id, amount, date, mode, note) VALUES (?, ?, ?, ?, ?, ?)', p.id, p.installment_id, p.amount, p.date, p.mode, p.note);
}
