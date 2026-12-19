/**
 * The core Db API on Node's built-in SQLite. Used by the tests (Jest and the server's end-to-end
 * tests) and by the server to derive the schema manifest from the migrations.
 */
import { DatabaseSync } from 'node:sqlite';
import type { Db, SqlValue } from '../db/adapter.ts';
import { migrate } from '../db/migrate.ts';
import { installSyncTriggers } from '../sync/local.ts';

export type TestDb = Db;

type Param = string | number | null | Uint8Array;
const norm = (params: unknown[]): Param[] => {
  const flat = params.length === 1 && Array.isArray(params[0]) ? (params[0] as unknown[]) : params;
  return flat.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : (p as Param)));
};

export function createTestDb(): Db {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  // Real BEGIN/COMMIT/ROLLBACK like expo-sqlite; a nested call just joins the outer transaction.
  let depth = 0;
  const txn = async (fn: () => Promise<void>) => {
    if (depth > 0) { await fn(); return; }
    depth++;
    raw.exec('BEGIN');
    try { await fn(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; } finally { depth--; }
  };
  const api: Db = {
    async execAsync(sql: string) { raw.exec(sql); },
    async runAsync(sql: string, ...params: SqlValue[]) {
      const r = raw.prepare(sql).run(...norm(params));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAllAsync<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
      return raw.prepare(sql).all(...norm(params)).map((r) => ({ ...r }) as T);
    },
    async getFirstAsync<T>(sql: string, ...params: SqlValue[]): Promise<T | null> {
      const r = raw.prepare(sql).get(...norm(params));
      return r ? ({ ...r } as T) : null;
    },
    async withTransactionAsync(task: () => Promise<void>) { await txn(() => task()); },
    async withExclusiveTransactionAsync(task: (t: Db) => Promise<void>) { await txn(() => task(api)); },
  };
  return api;
}

/** A fresh in-memory database at the current schema, with sync triggers installed (sync off). */
export async function createMigratedDb(): Promise<Db> {
  const db = createTestDb();
  await migrate(db);
  await installSyncTriggers(db);
  return db;
}
