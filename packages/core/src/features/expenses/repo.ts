import { getDb } from '../../db/adapter.ts';
import type { PayMode, Scope, Transaction, TxType } from '../../db/types.ts';
import type { ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { newId } from '../../lib/id.ts';

export interface TxInput {
  type: TxType; scope: Scope; amount: Paise; date: ISODate; category_id: string | null;
  mode: PayMode; note: string | null; attachment_uri: string | null; party_id?: string | null;
}

export interface TxRow extends Transaction { category_name: string | null; party_name: string | null }

export interface TxFilter {
  type: TxType;
  scope?: Scope | null;
  from?: ISODate | null;
  to?: ISODate | null;
  categoryId?: string | null;
  search?: string;
}

export async function insertTx(input: TxInput, id: string = newId()): Promise<string> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO transactions (id, type, scope, amount, date, category_id, mode, note, attachment_uri, party_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, input.type, input.scope, input.amount, input.date, input.category_id, input.mode, input.note, input.attachment_uri, input.party_id ?? null,
  );
  return id;
}

export async function updateTx(id: string, input: TxInput): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE transactions SET type = ?, scope = ?, amount = ?, date = ?, category_id = ?, mode = ?, note = ?, attachment_uri = ?, party_id = ? WHERE id = ?`,
    input.type, input.scope, input.amount, input.date, input.category_id, input.mode, input.note, input.attachment_uri, input.party_id ?? null, id,
  );
}

export async function getTx(id: string): Promise<Transaction | null> {
  const db = await getDb();
  return db.getFirstAsync<Transaction>('SELECT * FROM transactions WHERE id = ?', id);
}

/** Deletes and returns the row so the caller can offer Undo via restoreTx. */
export async function deleteTx(id: string): Promise<Transaction | null> {
  const db = await getDb();
  const row = await getTx(id);
  if (row) await db.runAsync('DELETE FROM transactions WHERE id = ?', id);
  return row;
}

export async function restoreTx(row: Transaction): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO transactions (id, type, scope, amount, date, category_id, mode, note, attachment_uri, party_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    row.id, row.type, row.scope, row.amount, row.date, row.category_id, row.mode, row.note, row.attachment_uri, row.party_id, row.created_at,
  );
}

export async function listTx(f: TxFilter): Promise<TxRow[]> {
  const db = await getDb();
  const q = f.search?.trim() ? `%${f.search.trim()}%` : null;
  return db.getAllAsync<TxRow>(
    `SELECT t.*, c.name AS category_name, p.name AS party_name
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
       LEFT JOIN parties p ON p.id = t.party_id
      WHERE t.type = ?1
        AND (?2 IS NULL OR t.scope = ?2)
        AND (?3 IS NULL OR t.date >= ?3)
        AND (?4 IS NULL OR t.date <= ?4)
        AND (?5 IS NULL OR t.category_id = ?5)
        AND (?6 IS NULL OR t.note LIKE ?6 OR c.name LIKE ?6 OR p.name LIKE ?6 OR CAST(t.amount / 100 AS TEXT) LIKE ?6)
      ORDER BY t.date DESC, t.created_at DESC
      LIMIT 1000`,
    f.type, f.scope ?? null, f.from ?? null, f.to ?? null, f.categoryId ?? null, q,
  );
}

/** Sum of one transaction type (from v_ledger, so salary/EMI/rent are included) between two dates. */
export async function ledgerTotal(direction: TxType, from: ISODate, to: ISODate, scope?: Scope | null): Promise<Paise> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ s: number | null }>(
    'SELECT SUM(amount) AS s FROM v_ledger WHERE direction = ? AND date BETWEEN ? AND ? AND (?4 IS NULL OR scope = ?4)',
    direction, from, to, scope ?? null,
  );
  return r?.s ?? 0;
}
