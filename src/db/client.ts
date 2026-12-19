import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { setDbProvider, type Db } from '@mm/core/db/adapter';
import { migrate } from '@mm/core/db/migrate';
import { setRandomSource } from '@mm/core/lib/id';
import { installSyncTriggers } from '@mm/core/sync/local';

export const DB_NAME = 'money-manager.db';

// Hermes has no Web Crypto; ids made on this phone use the OS random generator.
setRandomSource((bytes) => { Crypto.getRandomValues(bytes); });

let dbPromise: Promise<Db> | null = null;

/** Lazily opened singleton; the shared repositories (@mm/core) get it through setDbProvider below. */
export function getDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = (async () => {
      // Change events let sync send new entries right away.
      const db: Db = await SQLite.openDatabaseAsync(DB_NAME, { enableChangeListener: true });
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      // Exclusive transactions are not available in the browser preview.
      await migrate(db, { exclusive: Platform.OS !== 'web' });
      await installSyncTriggers(db);
      return db;
    })();
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

setDbProvider(getDb);
