import { getDb } from '../../db/adapter.ts';
import type { Party, PartyEntry, PartyKind } from '../../db/types.ts';
import type { ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { newId } from '../../lib/id.ts';

export interface PartyRow extends Party {
  balance: Paise;
  entry_count: number;
  last_activity: string | null;
}

export type PartyFilter = 'all' | 'get' | 'give' | 'settled';
export type PartySort = 'recent' | 'highest' | 'name' | 'oldest';

const nowIso = () => new Date().toISOString();

export async function listParties(kind: PartyKind, search: string, filter: PartyFilter, sort: PartySort): Promise<PartyRow[]> {
  const db = await getDb();
  const q = search.trim() ? `%${search.trim()}%` : null;
  const order = { recent: 'last_activity DESC', oldest: 'last_activity ASC', highest: 'ABS(balance) DESC', name: 'name COLLATE NOCASE ASC' }[sort];
  return db.getAllAsync<PartyRow>(
    `SELECT * FROM (
       SELECT p.*,
         COALESCE((SELECT SUM(CASE e.kind WHEN 'gave' THEN e.amount ELSE -e.amount END) FROM party_entries e WHERE e.party_id = p.id), 0) AS balance,
         (SELECT COUNT(*) FROM party_entries e WHERE e.party_id = p.id) AS entry_count,
         COALESCE((SELECT MAX(e.created_at) FROM party_entries e WHERE e.party_id = p.id), p.updated_at) AS last_activity
       FROM parties p WHERE p.kind = ?1 AND (?2 IS NULL OR p.name LIKE ?2 OR p.phone LIKE ?2)
     ) WHERE (?3 = 'all' OR (?3 = 'get' AND balance > 0) OR (?3 = 'give' AND balance < 0) OR (?3 = 'settled' AND balance = 0))
     ORDER BY ${order}`,
    kind, q, filter,
  );
}

/** Totals across all parties of one kind: what others owe me and what I owe. */
export async function partyTotals(kind?: PartyKind): Promise<{ get: Paise; give: Paise }> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ get: number | null; give: number | null }>(
    `WITH b AS (
       SELECT p.id, COALESCE(SUM(CASE e.kind WHEN 'gave' THEN e.amount ELSE -e.amount END), 0) AS bal
         FROM parties p LEFT JOIN party_entries e ON e.party_id = p.id
        WHERE (?1 IS NULL OR p.kind = ?1) GROUP BY p.id
     )
     SELECT SUM(CASE WHEN bal > 0 THEN bal END) AS get, SUM(CASE WHEN bal < 0 THEN -bal END) AS give FROM b`,
    kind ?? null,
  );
  return { get: r?.get ?? 0, give: r?.give ?? 0 };
}

export async function getParty(id: string): Promise<Party | null> {
  const db = await getDb();
  return db.getFirstAsync<Party>('SELECT * FROM parties WHERE id = ?', id);
}

export async function addParty(input: { name: string; phone: string | null; kind: PartyKind; relation?: string | null }): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.runAsync(
    'INSERT INTO parties (id, name, phone, kind, relation, is_family, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, input.name.trim(), input.phone, input.kind, input.relation ?? null, input.kind === 'family' ? 1 : 0, nowIso(),
  );
  return id;
}

export async function updateParty(id: string, fields: Partial<Pick<Party, 'name' | 'phone' | 'kind' | 'note' | 'interest_rate' | 'interest_period' | 'interest_from' | 'due_date' | 'relation'>>): Promise<void> {
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (keys.length === 0) return;
  const db = await getDb();
  await db.runAsync(
    `UPDATE parties SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
    ...keys.map((k) => fields[k] ?? null), id,
  );
}

export async function deleteParty(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE transactions SET party_id = NULL WHERE party_id = ?', id);
    await db.runAsync('DELETE FROM party_entries WHERE party_id = ?', id);
    await db.runAsync("DELETE FROM notes WHERE linked_type = 'party' AND linked_id = ?", id);
    await db.runAsync('DELETE FROM parties WHERE id = ?', id);
  });
}

export async function listEntries(partyId: string): Promise<PartyEntry[]> {
  const db = await getDb();
  return db.getAllAsync<PartyEntry>('SELECT * FROM party_entries WHERE party_id = ? ORDER BY date ASC, created_at ASC', partyId);
}

export async function getEntry(id: string): Promise<PartyEntry | null> {
  const db = await getDb();
  return db.getFirstAsync<PartyEntry>('SELECT * FROM party_entries WHERE id = ?', id);
}

export interface EntryInput { party_id: string; kind: 'gave' | 'got'; amount: Paise; date: ISODate; note: string | null; attachment_uri: string | null; is_interest?: boolean }

export async function addEntry(input: EntryInput): Promise<string> {
  const db = await getDb();
  const id = newId();
  const now = nowIso();
  await db.runAsync(
    'INSERT INTO party_entries (id, party_id, kind, amount, date, note, attachment_uri, is_interest, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, input.party_id, input.kind, input.amount, input.date, input.note, input.attachment_uri, input.is_interest ? 1 : 0, now,
  );
  await db.runAsync('UPDATE parties SET updated_at = ? WHERE id = ?', now, input.party_id);
  return id;
}

export async function updateEntry(id: string, input: Omit<EntryInput, 'party_id'>): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE party_entries SET kind = ?, amount = ?, date = ?, note = ?, attachment_uri = ? WHERE id = ?',
    input.kind, input.amount, input.date, input.note, input.attachment_uri, id);
}

export async function deleteEntry(id: string): Promise<PartyEntry | null> {
  const db = await getDb();
  const row = await getEntry(id);
  if (row) await db.runAsync('DELETE FROM party_entries WHERE id = ?', id);
  return row;
}

export async function restoreEntry(e: PartyEntry): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO party_entries (id, party_id, kind, amount, date, note, attachment_uri, is_interest, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    e.id, e.party_id, e.kind, e.amount, e.date, e.note, e.attachment_uri, e.is_interest, e.created_at,
  );
}
