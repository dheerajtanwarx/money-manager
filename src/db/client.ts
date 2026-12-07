import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';
import { migrations } from './migrations';
import { installSyncTriggers } from './sync';

export const DB_NAME = 'money-manager.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Lazily opened singleton so repos can be used outside React components. */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      // Change events let cloud sync send new entries right away.
      const db = await SQLite.openDatabaseAsync(DB_NAME, { enableChangeListener: true });
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      await migrate(db);
      await installSyncTriggers(db);
      return db;
    })();
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < migrations.length; v++) {
    const m = migrations[v]!;
    const run = async (txn: SQLite.SQLiteDatabase) => {
      await txn.execAsync(m.sql);
      if (m.seed) await m.seed(txn);
      await txn.execAsync(`PRAGMA user_version = ${v + 1}`);
    };
    // Exclusive transactions are not available in the browser preview.
    if (Platform.OS === 'web') await db.withTransactionAsync(() => run(db));
    else await db.withExclusiveTransactionAsync(run);
  }
}
