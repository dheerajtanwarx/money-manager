import { getDb } from '../../db/adapter.ts';
import type { PayMode } from '../../db/types.ts';
import type { ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { findCategoryByName } from '../categories/repo.ts';
import { insertTx } from '../expenses/repo.ts';
import { addEntry } from '../parties/repo.ts';

export interface FamilyMember {
  id: string; name: string; phone: string | null; relation: string | null;
  monthReceived: Paise;
  totalReceived: Paise;
  /** Money they gave me that I still have to return (their ledger balance, as a positive number). */
  toReturn: Paise;
}

/** One row in a person's history. gift = kept (income); borrowed = to return; returned = I paid back. */
export interface FamilyEntry {
  id: string;
  kind: 'gift' | 'borrowed' | 'returned';
  amount: Paise;
  date: ISODate;
  note: string | null;
}

export async function listFamily(month: string): Promise<FamilyMember[]> {
  const db = await getDb();
  return db.getAllAsync<FamilyMember>(
    `SELECT p.id, p.name, p.phone, p.relation,
       COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.party_id = p.id AND t.type = 'income' AND substr(t.date, 1, 7) = ?1), 0)
     + COALESCE((SELECT SUM(amount) FROM party_entries e WHERE e.party_id = p.id AND e.kind = 'got' AND substr(e.date, 1, 7) = ?1), 0) AS monthReceived,
       COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.party_id = p.id AND t.type = 'income'), 0)
     + COALESCE((SELECT SUM(amount) FROM party_entries e WHERE e.party_id = p.id AND e.kind = 'got'), 0) AS totalReceived,
       MAX(0, COALESCE((SELECT SUM(CASE e.kind WHEN 'got' THEN e.amount ELSE -e.amount END) FROM party_entries e WHERE e.party_id = p.id), 0)) AS toReturn
     FROM parties p WHERE p.kind = 'family' ORDER BY p.name`,
    month,
  );
}

export async function familyHistory(partyId: string): Promise<FamilyEntry[]> {
  const db = await getDb();
  return db.getAllAsync<FamilyEntry>(
    `SELECT id, 'gift' AS kind, amount, date, note, created_at AS k FROM transactions WHERE party_id = ?1 AND type = 'income'
     UNION ALL
     SELECT id, CASE kind WHEN 'got' THEN 'borrowed' ELSE 'returned' END, amount, date, note, created_at FROM party_entries WHERE party_id = ?1
     ORDER BY date DESC, k DESC`,
    partyId,
  );
}

export interface ReceiveInput {
  partyId: string; amount: Paise; date: ISODate; mode: PayMode; note: string | null;
  /** true -> entry in the person's ledger (to return), false -> Home income under "Family". */
  needToReturn: boolean;
}

export async function recordFamilyMoney(input: ReceiveInput): Promise<void> {
  if (input.needToReturn) {
    await addEntry({ party_id: input.partyId, kind: 'got', amount: input.amount, date: input.date, note: input.note, attachment_uri: null });
    return;
  }
  const cat = await findCategoryByName('Family', 'income');
  await insertTx({
    type: 'income', scope: 'home', amount: input.amount, date: input.date, category_id: cat?.id ?? null,
    mode: input.mode, note: input.note, attachment_uri: null, party_id: input.partyId,
  });
}
