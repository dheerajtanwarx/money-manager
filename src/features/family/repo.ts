import { getDb } from '../../db/client';
import type { Party, PayMode } from '../../db/types';
import type { ISODate } from '../../lib/date';
import type { Paise } from '../../lib/money';
import { newId } from '../../lib/id';
import { findCategoryByName } from '../categories/repo';
import { insertTx } from '../expenses/repo';

export interface FamilyMember extends Party {
  monthReceived: Paise;
  totalReceived: Paise;
  toReturn: Paise;
}

/** One row in a person's history: a gift (transaction) or money to be returned (debt). */
export interface FamilyEntry {
  id: string;
  kind: 'gift' | 'loan';
  amount: Paise;
  date: ISODate;
  mode: string;
  note: string | null;
  /** For loans: still owed (principal − repaid). */
  pending: Paise;
}

export async function listFamily(month: string): Promise<FamilyMember[]> {
  const db = await getDb();
  return db.getAllAsync<FamilyMember>(
    `SELECT p.*,
       COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.party_id = p.id AND t.type = 'income' AND substr(t.date, 1, 7) = ?1), 0)
     + COALESCE((SELECT SUM(principal) FROM debts d WHERE d.party_id = p.id AND d.direction = 'take' AND substr(d.date, 1, 7) = ?1), 0) AS monthReceived,
       COALESCE((SELECT SUM(amount) FROM transactions t WHERE t.party_id = p.id AND t.type = 'income'), 0)
     + COALESCE((SELECT SUM(principal) FROM debts d WHERE d.party_id = p.id AND d.direction = 'take'), 0) AS totalReceived,
       COALESCE((SELECT SUM(d.principal - COALESCE((SELECT SUM(x.amount - x.interest_part) FROM debt_payments x WHERE x.debt_id = d.id), 0))
                   FROM debts d WHERE d.party_id = p.id AND d.direction = 'take' AND d.status = 'open'), 0) AS toReturn
     FROM parties p WHERE p.is_family = 1 ORDER BY p.name`,
    month,
  );
}

export async function getParty(id: string): Promise<Party | null> {
  const db = await getDb();
  return db.getFirstAsync<Party>('SELECT * FROM parties WHERE id = ?', id);
}

export async function addFamilyMember(name: string, relation: string | null, phone: string | null): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.runAsync('INSERT INTO parties (id, name, phone, relation, is_family) VALUES (?, ?, ?, ?, 1)', id, name.trim(), phone, relation);
  return id;
}

export async function deleteFamilyMember(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE transactions SET party_id = NULL WHERE party_id = ?', id);
    await db.runAsync('DELETE FROM parties WHERE id = ?', id);
  });
}

export async function familyHistory(partyId: string): Promise<FamilyEntry[]> {
  const db = await getDb();
  return db.getAllAsync<FamilyEntry>(
    `SELECT id, 'gift' AS kind, amount, date, mode, note, 0 AS pending, created_at AS k FROM transactions WHERE party_id = ?1 AND type = 'income'
     UNION ALL
     SELECT d.id, 'loan', d.principal, d.date, 'cash', d.note,
            d.principal - COALESCE((SELECT SUM(x.amount - x.interest_part) FROM debt_payments x WHERE x.debt_id = d.id), 0), d.id
       FROM debts d WHERE d.party_id = ?1 AND d.direction = 'take'
     ORDER BY date DESC, k DESC`,
    partyId,
  );
}

export interface ReceiveInput {
  partyId: string; amount: Paise; date: ISODate; mode: PayMode; note: string | null;
  /** true -> saved as Udhaar (money to return), false -> Home income under "Family". */
  needToReturn: boolean;
}

export async function recordFamilyMoney(input: ReceiveInput): Promise<void> {
  if (input.needToReturn) {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO debts (id, party_id, direction, principal, date, scope, note) VALUES (?, ?, 'take', ?, ?, 'home', ?)`,
      newId(), input.partyId, input.amount, input.date, input.note,
    );
    return;
  }
  const cat = await findCategoryByName('Family', 'income');
  await insertTx({
    type: 'income', scope: 'home', amount: input.amount, date: input.date, category_id: cat?.id ?? null,
    mode: input.mode, note: input.note, attachment_uri: null, party_id: input.partyId,
  });
}

export async function deleteFamilyLoan(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM debts WHERE id = ?', id);
}
