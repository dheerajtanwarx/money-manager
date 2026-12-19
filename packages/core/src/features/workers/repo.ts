import { getDb } from '../../db/adapter.ts';
import type { PayMode, Scope, Worker, WorkerLeave, WorkerPayment } from '../../db/types.ts';
import type { ISODate, MonthKey } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { newId } from '../../lib/id.ts';
import { balanceDue, workerLedger, type MonthLedger, type PaymentKind, type SalaryType } from './logic.ts';

export interface WorkerInput {
  name: string; phone: string | null; salary_type: SalaryType; salary_amount: Paise; joining_date: ISODate;
  leaving_date: ISODate | null; scope: Scope; active: boolean; notes: string | null;
}

export interface WorkerSummary extends Worker { balance: Paise; monthEarned: Paise }

export async function listWorkers(): Promise<Worker[]> {
  const db = await getDb();
  return db.getAllAsync<Worker>('SELECT * FROM workers ORDER BY active DESC, name COLLATE NOCASE');
}

export async function getWorker(id: string): Promise<Worker | null> {
  const db = await getDb();
  return db.getFirstAsync<Worker>('SELECT * FROM workers WHERE id = ?', id);
}

export async function saveWorker(input: WorkerInput, id?: string): Promise<string> {
  const db = await getDb();
  const wid = id ?? newId();
  if (id) {
    await db.runAsync(
      `UPDATE workers SET name = ?, phone = ?, salary_type = ?, salary_amount = ?, joining_date = ?, leaving_date = ?, scope = ?, active = ?, notes = ? WHERE id = ?`,
      input.name.trim(), input.phone, input.salary_type, input.salary_amount, input.joining_date, input.leaving_date, input.scope, input.active ? 1 : 0, input.notes, id,
    );
  } else {
    await db.runAsync(
      `INSERT INTO workers (id, name, phone, salary_type, salary_amount, joining_date, leaving_date, scope, active, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      wid, input.name.trim(), input.phone, input.salary_type, input.salary_amount, input.joining_date, input.leaving_date, input.scope, input.active ? 1 : 0, input.notes,
    );
  }
  return wid;
}

export async function deleteWorker(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM notes WHERE linked_type = 'worker' AND linked_id = ?", id);
    await db.runAsync('DELETE FROM workers WHERE id = ?', id); // payments, leaves, settlements cascade
  });
}

export async function workerData(id: string): Promise<{ payments: WorkerPayment[]; leaves: WorkerLeave[]; settled: { month: string; settled_at: string; closing_balance: number }[] }> {
  const db = await getDb();
  const [payments, leaves, settled] = await Promise.all([
    db.getAllAsync<WorkerPayment>('SELECT * FROM worker_payments WHERE worker_id = ? ORDER BY date DESC, id DESC', id),
    db.getAllAsync<WorkerLeave>('SELECT * FROM worker_leaves WHERE worker_id = ? ORDER BY from_date DESC', id),
    db.getAllAsync<{ month: string; settled_at: string; closing_balance: number }>('SELECT month, settled_at, closing_balance FROM worker_month_settlements WHERE worker_id = ?', id),
  ]);
  return { payments, leaves, settled };
}

export async function ledgerFor(w: Worker, asOf: ISODate): Promise<MonthLedger[]> {
  const { payments, leaves } = await workerData(w.id);
  return workerLedger(w, leaves, payments, asOf);
}

/** Every worker with their current balance (owed > 0, advance < 0). */
export async function workerSummaries(asOf: ISODate): Promise<WorkerSummary[]> {
  const db = await getDb();
  const [workers, payments, leaves] = await Promise.all([
    listWorkers(),
    db.getAllAsync<WorkerPayment>('SELECT * FROM worker_payments'),
    db.getAllAsync<WorkerLeave>('SELECT * FROM worker_leaves'),
  ]);
  return workers.map((w) => {
    const p = payments.filter((x) => x.worker_id === w.id);
    const l = leaves.filter((x) => x.worker_id === w.id);
    const rows = workerLedger(w, l, p, asOf);
    const last = rows[rows.length - 1];
    return { ...w, balance: last?.closing ?? 0, monthEarned: last ? last.gross - last.deduction : 0 };
  });
}

/** Total salary currently owed to workers (positive balances only). */
export async function totalSalaryOwed(asOf: ISODate): Promise<Paise> {
  const all = await workerSummaries(asOf);
  return all.reduce((s, w) => s + Math.max(0, w.balance), 0);
}

export interface PaymentInput { worker_id: string; amount: Paise; date: ISODate; kind: PaymentKind; mode: PayMode; period_month: MonthKey | null; note: string | null }

export async function savePayment(input: PaymentInput, id?: string): Promise<string> {
  const db = await getDb();
  const pid = id ?? newId();
  if (id) {
    await db.runAsync('UPDATE worker_payments SET amount = ?, date = ?, kind = ?, mode = ?, period_month = ?, note = ? WHERE id = ?',
      input.amount, input.date, input.kind, input.mode, input.period_month, input.note, id);
  } else {
    await db.runAsync('INSERT INTO worker_payments (id, worker_id, amount, date, kind, mode, period_month, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      pid, input.worker_id, input.amount, input.date, input.kind, input.mode, input.period_month, input.note);
  }
  return pid;
}

export async function getPayment(id: string): Promise<WorkerPayment | null> {
  const db = await getDb();
  return db.getFirstAsync<WorkerPayment>('SELECT * FROM worker_payments WHERE id = ?', id);
}

export async function deletePayment(id: string): Promise<WorkerPayment | null> {
  const db = await getDb();
  const row = await getPayment(id);
  if (row) await db.runAsync('DELETE FROM worker_payments WHERE id = ?', id);
  return row;
}

export async function restorePayment(p: WorkerPayment): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO worker_payments (id, worker_id, amount, date, kind, mode, period_month, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    p.id, p.worker_id, p.amount, p.date, p.kind, p.mode, p.period_month, p.note);
}

export interface LeaveInput { worker_id: string; from_date: ISODate; to_date: ISODate; days: number; deduction_amount: Paise; is_manual: boolean; remark: string | null }

export async function saveLeave(input: LeaveInput, id?: string): Promise<string> {
  const db = await getDb();
  const lid = id ?? newId();
  if (id) {
    await db.runAsync('UPDATE worker_leaves SET from_date = ?, to_date = ?, days = ?, deduction_amount = ?, is_manual = ?, remark = ? WHERE id = ?',
      input.from_date, input.to_date, input.days, input.deduction_amount, input.is_manual ? 1 : 0, input.remark, id);
  } else {
    await db.runAsync('INSERT INTO worker_leaves (id, worker_id, from_date, to_date, days, deduction_amount, is_manual, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      lid, input.worker_id, input.from_date, input.to_date, input.days, input.deduction_amount, input.is_manual ? 1 : 0, input.remark);
  }
  return lid;
}

export async function getLeave(id: string): Promise<WorkerLeave | null> {
  const db = await getDb();
  return db.getFirstAsync<WorkerLeave>('SELECT * FROM worker_leaves WHERE id = ?', id);
}

export async function deleteLeave(id: string): Promise<WorkerLeave | null> {
  const db = await getDb();
  const row = await getLeave(id);
  if (row) await db.runAsync('DELETE FROM worker_leaves WHERE id = ?', id);
  return row;
}

export async function restoreLeave(l: WorkerLeave): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO worker_leaves (id, worker_id, from_date, to_date, days, deduction_amount, is_manual, remark) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    l.id, l.worker_id, l.from_date, l.to_date, l.days, l.deduction_amount, l.is_manual, l.remark);
}

export async function markMonthSettled(workerId: string, month: MonthKey, closing: Paise): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO worker_month_settlements (worker_id, month, settled_at, closing_balance) VALUES (?, ?, ?, ?)
     ON CONFLICT(worker_id, month) DO UPDATE SET settled_at = excluded.settled_at, closing_balance = excluded.closing_balance`,
    workerId, month, new Date().toISOString(), closing,
  );
}

export async function unsettleMonth(workerId: string, month: MonthKey): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM worker_month_settlements WHERE worker_id = ? AND month = ?', workerId, month);
}

export { balanceDue };
