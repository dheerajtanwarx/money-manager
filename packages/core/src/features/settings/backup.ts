import { getDb } from '../../db/adapter.ts';
import { isInternalTable } from '../../sync/local.ts';
import { buildBackup, DEVICE_ONLY_SETTINGS, orderTables, type Backup, type Row } from './logic.ts';

async function tableNames(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  return rows.map((r) => r.name).filter((n) => !isInternalTable(n));
}

async function columns(table: string): Promise<string[]> {
  const db = await getDb();
  return (await db.getAllAsync<{ name: string }>(`PRAGMA table_info("${table}")`)).map((c) => c.name);
}

export async function schemaVersion(): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
}

/** Every row of every table (device-only settings removed). */
export async function exportData(now: string = new Date().toISOString()): Promise<Backup> {
  const db = await getDb();
  const tables: Record<string, Row[]> = {};
  for (const name of await tableNames()) tables[name] = await db.getAllAsync<Row>(`SELECT * FROM "${name}"`);
  return buildBackup(tables, await schemaVersion(), now);
}

/**
 * Replaces all data with the backup in one transaction: if anything fails (e.g. broken links
 * between rows) nothing changes. Only columns that exist in this app version are copied, so
 * backups from older versions restore too (new columns get their defaults).
 * The PIN / app-lock settings of this phone are kept.
 */
export async function restoreData(b: Backup): Promise<void> {
  const db = await getDb();
  const existing = await tableNames();
  const order = orderTables(existing);
  const cols: Record<string, string[]> = {};
  for (const t of existing) cols[t] = await columns(t);
  const keep = DEVICE_ONLY_SETTINGS.map(() => '?').join(', ');
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync('PRAGMA defer_foreign_keys = ON');
    for (const t of [...order].reverse()) {
      if (t === 'settings') await txn.runAsync(`DELETE FROM settings WHERE key NOT IN (${keep})`, ...DEVICE_ONLY_SETTINGS);
      else await txn.runAsync(`DELETE FROM "${t}"`);
    }
    for (const t of order) {
      const rows = b.tables[t];
      if (!rows?.length) continue;
      const allowed = cols[t] ?? [];
      for (const r of rows) {
        if (t === 'settings' && DEVICE_ONLY_SETTINGS.includes(String(r.key))) continue;
        const keys = Object.keys(r).filter((k) => allowed.includes(k));
        if (!keys.length) continue;
        await txn.runAsync(
          `INSERT OR REPLACE INTO "${t}" (${keys.map((k) => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          ...keys.map((k) => r[k] ?? null));
      }
    }
  });
}
