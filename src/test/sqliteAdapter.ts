/**
 * Test-only stand-in for expo-sqlite using Node's built-in SQLite, so repositories and
 * migrations can be exercised in Jest without a device. Implements just the async API we use.
 */
import { DatabaseSync } from 'node:sqlite';
import { migrations } from '../db/migrations';
import { installSyncTriggers } from '../db/sync';

export interface TestDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: unknown[]): Promise<{ changes: number; lastInsertRowId: number }>;
  getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  withExclusiveTransactionAsync(task: (txn: TestDb) => Promise<void>): Promise<void>;
}

type Param = string | number | null;
const norm = (params: unknown[]): Param[] => {
  const flat = params.length === 1 && Array.isArray(params[0]) ? (params[0] as unknown[]) : params;
  return flat.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : (p as Param)));
};

export function createTestDb(): TestDb {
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
  const api: TestDb = {
    async execAsync(sql: string) { raw.exec(sql); },
    async runAsync(sql: string, ...params: unknown[]) {
      const r = raw.prepare(sql).run(...norm(params));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    async getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]> {
      return raw.prepare(sql).all(...norm(params)).map((r) => ({ ...r }) as T);
    },
    async getFirstAsync<T>(sql: string, ...params: unknown[]): Promise<T | null> {
      const r = raw.prepare(sql).get(...norm(params));
      return r ? ({ ...r } as T) : null;
    },
    async withTransactionAsync(task: () => Promise<void>) { await txn(() => task()); },
    async withExclusiveTransactionAsync(task: (txn: TestDb) => Promise<void>) { await txn(() => task(api)); },
  };
  return api;
}

export async function createMigratedDb(): Promise<TestDb> {
  const db = createTestDb();
  for (let v = 0; v < migrations.length; v++) {
    const m = migrations[v]!;
    await db.execAsync(m.sql);
    if (m.seed) await m.seed(db as never);
    await db.execAsync(`PRAGMA user_version = ${v + 1}`);
  }
  await installSyncTriggers(db as never);
  return db;
}
