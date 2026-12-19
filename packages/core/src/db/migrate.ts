import type { Db } from './adapter.ts';
import { migrations } from './migrations/index.ts';

/** Current schema version of this code: what PRAGMA user_version becomes after migrate(). */
export const SCHEMA_VERSION = migrations.length;

/**
 * Brings the database up to SCHEMA_VERSION. Each migration runs in its own transaction together with
 * the user_version bump, so a crash never leaves a half-applied step.
 * `exclusive: false` for engines without exclusive transactions (browser).
 */
export async function migrate(db: Db, { exclusive = true }: { exclusive?: boolean } = {}): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < migrations.length; v++) {
    const m = migrations[v]!;
    const run = async (txn: Db) => {
      await txn.execAsync(m.sql);
      if (m.seed) await m.seed(txn);
      await txn.execAsync(`PRAGMA user_version = ${v + 1}`);
    };
    if (exclusive) await db.withExclusiveTransactionAsync(run);
    else await db.withTransactionAsync(() => run(db));
  }
}
