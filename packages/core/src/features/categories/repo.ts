import { getDb } from '../../db/adapter.ts';
import type { Category, Scope, TxType } from '../../db/types.ts';
import { newId } from '../../lib/id.ts';

export async function listCategories(type?: TxType, includeArchived = false): Promise<Category[]> {
  const db = await getDb();
  return db.getAllAsync<Category>(
    `SELECT * FROM categories WHERE (?1 IS NULL OR type = ?1) AND (?2 = 1 OR archived = 0) ORDER BY sort, name`,
    type ?? null, includeArchived ? 1 : 0,
  );
}

export async function findCategoryByName(name: string, type: TxType): Promise<Category | null> {
  const db = await getDb();
  return db.getFirstAsync<Category>('SELECT * FROM categories WHERE name = ? AND type = ? AND archived = 0 ORDER BY sort LIMIT 1', name, type);
}

export async function addCategory(name: string, type: TxType, scope: Scope | null): Promise<string> {
  const db = await getDb();
  const id = newId();
  const max = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(sort) AS m FROM categories');
  await db.runAsync('INSERT INTO categories (id, name, type, scope, sort) VALUES (?, ?, ?, ?, ?)', id, name.trim(), type, scope, (max?.m ?? 0) + 1);
  return id;
}

export async function renameCategory(id: string, name: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE categories SET name = ? WHERE id = ?', name.trim(), id);
}

/** Categories in use are archived (hidden), never deleted, so old entries keep their label. */
export async function removeCategory(id: string): Promise<'deleted' | 'archived'> {
  const db = await getDb();
  const used = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM transactions WHERE category_id = ?', id);
  if ((used?.n ?? 0) > 0) {
    await db.runAsync('UPDATE categories SET archived = 1 WHERE id = ?', id);
    return 'archived';
  }
  await db.runAsync('DELETE FROM categories WHERE id = ?', id);
  return 'deleted';
}

export async function restoreCategory(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE categories SET archived = 0 WHERE id = ?', id);
}
