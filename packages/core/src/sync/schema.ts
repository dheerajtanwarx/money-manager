import type { Db } from '../db/adapter.ts';
import { syncedTables } from './local.ts';

/**
 * The tables and columns a schema version has, derived from the migrations themselves (run on an empty
 * database). The server uses it to accept only known tables and columns, so there is no second list to
 * keep in step with the app.
 */
export interface TableSchema { columns: string[]; pk: string[] }
export interface SchemaManifest { version: number; tables: Record<string, TableSchema> }

export async function buildSchemaManifest(db: Db): Promise<SchemaManifest> {
  const version = (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  const tables: Record<string, TableSchema> = {};
  for (const t of await syncedTables(db)) {
    const info = await db.getAllAsync<{ name: string; pk: number }>(`PRAGMA table_info("${t}")`);
    const pk = info.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
    if (pk.length) tables[t] = { columns: info.map((c) => c.name), pk };
  }
  return { version, tables };
}
