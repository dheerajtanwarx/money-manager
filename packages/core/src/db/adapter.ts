/**
 * The database API that repositories use. It is the subset of expo-sqlite's async API the app
 * already relied on, so the phone passes its expo-sqlite database straight in; the web app will pass
 * a SQLite-WASM worker client, and tests a node:sqlite wrapper (test/sqliteAdapter.ts).
 */
export type SqlValue = string | number | boolean | null | Uint8Array;

export interface RunResult { changes: number; lastInsertRowId: number }

export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: SqlValue[]): Promise<RunResult>;
  getAllAsync<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: SqlValue[]): Promise<T | null>;
  /** Runs `task` in a transaction; a nested call joins the outer one. */
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  /** Like withTransactionAsync, but nothing else may use the database meanwhile (expo-sqlite semantics). */
  withExclusiveTransactionAsync(task: (txn: Db) => Promise<void>): Promise<void>;
}

let provider: (() => Promise<Db>) | null = null;

/** Each platform registers how to open its database, once, at startup. */
export function setDbProvider(open: () => Promise<Db>): void {
  provider = open;
}

/** The app's database (opened and migrated by the platform's provider). */
export function getDb(): Promise<Db> {
  if (!provider) return Promise.reject(new Error('No database: call setDbProvider() at startup.'));
  return provider();
}
