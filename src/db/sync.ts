import type { SQLiteDatabase } from 'expo-sqlite';
import { DEVICE_ONLY_SETTINGS } from '../features/settings/logic';

/**
 * Live cloud sync, phone side. Every insert / update / delete in a data table is recorded in
 * `sync_outbox` by triggers (only while cloud sync is on). The outbox is the offline queue:
 * it is sent to the server whenever the phone is online, then cleared.
 *
 * Triggers are rebuilt every time the database opens, so tables added by future migrations and
 * changes to the device-only settings list are picked up without a migration.
 * Nothing here changes PRAGMA user_version, so backup files are unaffected.
 */

export const OUTBOX = 'sync_outbox';

/** Tables that are never synced or backed up. */
export function isInternalTable(name: string): boolean {
  return name === OUTBOX || name.startsWith('sqlite_');
}

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** SQL expression for a row's id: the primary key, or "a|b" for a two-column key. */
export async function rowIdExpr(db: Pick<SQLiteDatabase, 'getAllAsync'>, table: string, prefix = ''): Promise<string | null> {
  const cols = (await db.getAllAsync<{ name: string; pk: number }>(`PRAGMA table_info("${table}")`))
    .filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk);
  if (!cols.length) return null;
  return cols.map((c) => `CAST(${prefix}"${c.name}" AS TEXT)`).join(` || '|' || `);
}

export async function syncedTables(db: Pick<SQLiteDatabase, 'getAllAsync'>): Promise<string[]> {
  const rows = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
  return rows.map((r) => r.name).filter((n) => !isInternalTable(n));
}

export async function installSyncTriggers(db: SQLiteDatabase): Promise<void> {
  const sql: string[] = [
    `CREATE TABLE IF NOT EXISTS ${OUTBOX} (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, row_id TEXT NOT NULL, UNIQUE (tbl, row_id) ON CONFLICT REPLACE);`,
  ];
  const on = `(SELECT value FROM settings WHERE key = 'cloudSync') = '1'`;
  const deviceOnly = DEVICE_ONLY_SETTINGS.map(q).join(', ');
  for (const t of await syncedTables(db)) {
    const idNew = await rowIdExpr(db, t, 'NEW.');
    const idOld = await rowIdExpr(db, t, 'OLD.');
    for (const op of ['ins', 'upd', 'del']) sql.push(`DROP TRIGGER IF EXISTS "sync_${t}_${op}";`);
    if (!idNew || !idOld) continue;
    const when = (ref: 'NEW' | 'OLD') => (t === 'settings' ? `${on} AND ${ref}.key NOT IN (${deviceOnly})` : on);
    const put = (id: string) => `INSERT INTO ${OUTBOX} (tbl, row_id) VALUES (${q(t)}, ${id});`;
    sql.push(
      `CREATE TRIGGER "sync_${t}_ins" AFTER INSERT ON "${t}" WHEN ${when('NEW')} BEGIN ${put(idNew)} END;`,
      // Both ids: if the key itself changed, the old document must be removed too.
      `CREATE TRIGGER "sync_${t}_upd" AFTER UPDATE ON "${t}" WHEN ${when('NEW')} BEGIN ${put(idOld)} ${put(idNew)} END;`,
      `CREATE TRIGGER "sync_${t}_del" AFTER DELETE ON "${t}" WHEN ${when('OLD')} BEGIN ${put(idOld)} END;`,
    );
  }
  await db.execAsync(sql.join('\n'));
}

/** Queues every row of every table (first upload, or after turning sync back on). */
export async function enqueueAll(db: SQLiteDatabase): Promise<void> {
  const deviceOnly = DEVICE_ONLY_SETTINGS.map(q).join(', ');
  await db.withTransactionAsync(async () => {
    await db.execAsync(`DELETE FROM ${OUTBOX}`);
    for (const t of await syncedTables(db)) {
      const id = await rowIdExpr(db, t);
      if (!id) continue;
      const where = t === 'settings' ? ` WHERE key NOT IN (${deviceOnly})` : '';
      await db.execAsync(`INSERT INTO ${OUTBOX} (tbl, row_id) SELECT ${q(t)}, ${id} FROM "${t}"${where}`);
    }
  });
}

export async function pendingCount(db: SQLiteDatabase): Promise<number> {
  return (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${OUTBOX}`))?.n ?? 0;
}

export type Change = { t: string; id: string; row: Record<string, string | number | null> | null };

/** The oldest queued changes, with each row's current values (null = the row was deleted). */
export async function readOutbox(db: SQLiteDatabase, limit = 300): Promise<{ seqs: number[]; changes: Change[] }> {
  const items = await db.getAllAsync<{ seq: number; tbl: string; row_id: string }>(
    `SELECT seq, tbl, row_id FROM ${OUTBOX} ORDER BY seq LIMIT ?`, limit);
  const byTable = new Map<string, string[]>();
  for (const it of items) byTable.set(it.tbl, [...(byTable.get(it.tbl) ?? []), it.row_id]);
  const current = new Map<string, Record<string, string | number | null>>();
  const existing = new Set(await syncedTables(db));
  for (const [t, ids] of byTable) {
    const id = existing.has(t) ? await rowIdExpr(db, t) : null;
    if (!id) continue;
    const rows = await db.getAllAsync<Record<string, string | number | null> & { __id: string }>(
      `SELECT *, ${id} AS __id FROM "${t}" WHERE ${id} IN (${ids.map(() => '?').join(', ')})`, ...ids);
    for (const { __id, ...row } of rows) current.set(`${t}\u0000${__id}`, row);
  }
  return {
    seqs: items.map((i) => i.seq),
    changes: items.map((i) => ({ t: i.tbl, id: i.row_id, row: current.get(`${i.tbl}\u0000${i.row_id}`) ?? null })),
  };
}

/** Removes sent changes. A row edited again while sending got a new seq and stays queued. */
export async function clearOutbox(db: SQLiteDatabase, seqs?: number[]): Promise<void> {
  if (!seqs) { await db.execAsync(`DELETE FROM ${OUTBOX}`); return; }
  if (!seqs.length) return;
  await db.runAsync(`DELETE FROM ${OUTBOX} WHERE seq IN (${seqs.map(() => '?').join(', ')})`, ...seqs);
}
