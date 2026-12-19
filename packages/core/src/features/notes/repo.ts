import { getDb } from '../../db/adapter.ts';
import type { Note } from '../../db/types.ts';
import type { ISODate } from '../../lib/date.ts';
import { newId } from '../../lib/id.ts';

export type LinkType = 'worker' | 'party' | 'tenant' | 'loan';

export interface NoteRow extends Note { linked_name: string | null }

export interface NoteFilter {
  search?: string;
  from?: ISODate | null;
  to?: ISODate | null;
  linkedType?: LinkType | null;
  linkedId?: string | null;
}

/** Name of the linked person/loan, resolved in SQL so lists show "Raju" instead of an id. */
const LINKED_NAME = `CASE n.linked_type
    WHEN 'worker' THEN (SELECT name FROM workers WHERE id = n.linked_id)
    WHEN 'party'  THEN (SELECT name FROM parties WHERE id = n.linked_id)
    WHEN 'tenant' THEN (SELECT name FROM tenants WHERE id = n.linked_id)
    WHEN 'loan'   THEN (SELECT name FROM loans WHERE id = n.linked_id)
  END`;

export async function listNotes(f: NoteFilter = {}): Promise<NoteRow[]> {
  const db = await getDb();
  const q = f.search?.trim() ? `%${f.search.trim()}%` : null;
  return db.getAllAsync<NoteRow>(
    `SELECT * FROM (SELECT n.*, ${LINKED_NAME} AS linked_name FROM notes n) n
      WHERE (?1 IS NULL OR n.title LIKE ?1 OR n.body LIKE ?1 OR n.linked_name LIKE ?1)
        AND (?2 IS NULL OR n.date >= ?2)
        AND (?3 IS NULL OR n.date <= ?3)
        AND (?4 IS NULL OR n.linked_type = ?4)
        AND (?5 IS NULL OR n.linked_id = ?5)
      ORDER BY n.date DESC, n.id DESC
      LIMIT 500`,
    q, f.from ?? null, f.to ?? null, f.linkedType ?? null, f.linkedId ?? null,
  );
}

export async function getNote(id: string): Promise<NoteRow | null> {
  const db = await getDb();
  return db.getFirstAsync<NoteRow>(`SELECT n.*, ${LINKED_NAME} AS linked_name FROM notes n WHERE n.id = ?`, id);
}

export interface NoteInput { title: string; body: string | null; date: ISODate; linked_type: LinkType | null; linked_id: string | null }

export async function saveNote(input: NoteInput, id?: string): Promise<string> {
  const db = await getDb();
  const nid = id ?? newId();
  if (id) {
    await db.runAsync('UPDATE notes SET title = ?, body = ?, date = ?, linked_type = ?, linked_id = ? WHERE id = ?',
      input.title.trim(), input.body, input.date, input.linked_type, input.linked_id, id);
  } else {
    await db.runAsync('INSERT INTO notes (id, title, body, date, linked_type, linked_id) VALUES (?, ?, ?, ?, ?, ?)',
      nid, input.title.trim(), input.body, input.date, input.linked_type, input.linked_id);
  }
  return nid;
}

export async function deleteNote(id: string): Promise<Note | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<Note>('SELECT * FROM notes WHERE id = ?', id);
  if (row) await db.runAsync('DELETE FROM notes WHERE id = ?', id);
  return row;
}

export async function restoreNote(n: Note): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO notes (id, title, body, date, linked_type, linked_id) VALUES (?, ?, ?, ?, ?, ?)',
    n.id, n.title, n.body, n.date, n.linked_type, n.linked_id);
}

export interface LinkTarget { type: LinkType; id: string; name: string; sub: string | null }

/** Everyone/everything a note can be linked to. */
export async function linkTargets(): Promise<LinkTarget[]> {
  const db = await getDb();
  return db.getAllAsync<LinkTarget>(
    `SELECT 'worker' AS type, id, name, 'Staff' AS sub FROM workers
     UNION ALL SELECT 'party', id, name, kind FROM parties
     UNION ALL SELECT 'tenant', id, name, 'Tenant' FROM tenants
     UNION ALL SELECT 'loan', id, name, lender FROM loans
     ORDER BY name COLLATE NOCASE`,
  );
}
