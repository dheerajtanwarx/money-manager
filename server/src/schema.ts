import { createMigratedDb } from '../../packages/core/src/test/sqliteAdapter.ts';
import { buildSchemaManifest, type SchemaManifest } from '../../packages/core/src/sync/schema.ts';

/**
 * Tables and columns the server accepts, derived at startup from the app's own migrations
 * (@mm/core), so the server never needs a second hand-kept list.
 */
export async function loadSchema(): Promise<SchemaManifest> {
  return buildSchemaManifest(await createMigratedDb());
}

/** Oldest app schema allowed to sync (5 = first version with sync v2). */
export const MIN_CLIENT_SCHEMA = 5;
