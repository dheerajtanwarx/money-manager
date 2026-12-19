import type { Db } from '../adapter.ts';
import { migration001 } from './001_init.ts';
import { migration002, migration002Categories, migration002Settings } from './002_daily_family.ts';
import { LEDGER_VIEW } from './ledgerView.ts';
import { migration003 } from './003_parties.ts';
import { migration004 } from './004_loans.ts';
import { migration005 } from './005_rentals.ts';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../defaults.ts';
import { newId } from '../../lib/id.ts';

type Txn = Pick<Db, 'execAsync' | 'runAsync' | 'getFirstAsync'>;

export interface Migration {
  sql: string;
  /** Runs after `sql`, inside the same transaction. */
  seed?: (txn: Txn) => Promise<void>;
}

async function addCategory(txn: Txn, c: { name: string; type: string; scope: string | null }): Promise<void> {
  const exists = await txn.getFirstAsync<{ id: string }>(
    'SELECT id FROM categories WHERE name = ? AND type = ? AND scope IS ?', c.name, c.type, c.scope);
  if (exists) return;
  const max = await txn.getFirstAsync<{ m: number | null }>('SELECT MAX(sort) AS m FROM categories');
  await txn.runAsync('INSERT INTO categories (id, name, type, scope, is_default, sort) VALUES (?, ?, ?, ?, 1, ?)',
    newId(), c.name, c.type, c.scope, (max?.m ?? 0) + 1);
}

async function addSettings(txn: Txn, values: Record<string, string>): Promise<void> {
  for (const [k, v] of Object.entries(values)) {
    await txn.runAsync('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)', k, v);
  }
}

/** Ordered list. Index + 1 = schema version stored in PRAGMA user_version. Never edit a shipped migration. */
export const migrations: readonly Migration[] = [
  {
    sql: migration001,
    seed: async (txn) => {
      for (const c of DEFAULT_CATEGORIES) await addCategory(txn, c);
      await addSettings(txn, DEFAULT_SETTINGS);
    },
  },
  {
    sql: migration002 + LEDGER_VIEW,
    seed: async (txn) => {
      for (const c of migration002Categories) await addCategory(txn, c);
      await addSettings(txn, migration002Settings);
    },
  },
  { sql: migration003 },
  { sql: migration004 },
  { sql: migration005 },
];
