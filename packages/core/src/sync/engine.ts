import type { Db } from '../db/adapter.ts';
import {
  advanceClock, applyChanges, clearLocalData, clearOutbox, enqueueAll, getState, hasUserData, pendingCount, readOutbox, setState, META,
} from './local.ts';
import { MAX_PULL, type PulledChange, type PullResponse, type PushRequest, type PushResponse, type ResetResponse, type StatusResponse } from './protocol.ts';

/** How the engine talks to the server; each app implements it with its signed-in HTTP client. */
export interface Transport {
  push(body: PushRequest): Promise<PushResponse>;
  pull(since: number, limit: number): Promise<PullResponse>;
  status(): Promise<StatusResponse>;
  reset(): Promise<ResetResponse>;
}

const PUSH_BATCH = 300;
/** Safety stop for a pull loop (1000 pages × 1000 rows is far beyond one household's books). */
const MAX_PAGES = 1000;

async function schemaVersion(db: Db): Promise<number> {
  return (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
}

export interface SyncInfo { enabled: boolean; account: string | null; pending: number; lastSyncAt: string | null }

export async function syncInfo(db: Db): Promise<SyncInfo> {
  return {
    enabled: (await getState(db, 'enabled')) === '1',
    account: await getState(db, 'account'),
    pending: await pendingCount(db),
    lastSyncAt: await getState(db, 'lastSyncAt'),
  };
}

async function pushAll(db: Db, transport: Transport): Promise<number> {
  const schema = await schemaVersion(db);
  const deviceId = (await getState(db, 'device')) ?? 'unknown';
  let sent = 0;
  for (;;) {
    const { seqs, changes } = await readOutbox(db, PUSH_BATCH);
    if (!seqs.length) return sent;
    await transport.push({ schema, deviceId, changes });
    // Rejected rows are cleared too: the server's newer version comes back with the pull.
    await clearOutbox(db, seqs);
    sent += changes.length;
  }
}

async function pullAll(db: Db, transport: Transport): Promise<{ pulled: number; tables: string[] }> {
  let cursor = Number((await getState(db, 'cursor')) ?? '0');
  // All pages first, then one transaction: a child may come in an earlier page than its parent.
  const all: PulledChange[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const r = await transport.pull(cursor, MAX_PULL);
    all.push(...r.changes);
    cursor = r.next;
    if (!r.more) break;
  }
  const res = await applyChanges(db, all);
  await setState(db, 'cursor', String(cursor));
  return { pulled: res.applied, tables: res.tables };
}

export interface SyncResult { pushed: number; pulled: number; tables: string[] }

/**
 * One full round: send everything queued, fetch everything new, then send whatever the pull repaired.
 * Throws on network or server errors; nothing is lost (the outbox and cursor only advance on success).
 */
export async function syncNow(db: Db, transport: Transport): Promise<SyncResult | null> {
  if ((await getState(db, 'enabled')) !== '1') return null;
  let pushed = await pushAll(db, transport);
  const { pulled, tables } = await pullAll(db, transport);
  if (await pendingCount(db)) pushed += await pushAll(db, transport);
  await setState(db, 'lastSyncAt', new Date().toISOString());
  return { pushed, pulled, tables };
}

/* ---------- linking a device to an account (docs/architecture.md §3.6) ---------- */

/**
 * - `resume`: already linked to this account.
 * - `upload`: the cloud account is empty; this device's data becomes the account's data.
 * - `download`: this device has nothing the user entered; it takes the account's data.
 * - `choose`: both have data; the user decides (use cloud data / replace cloud data / cancel). Two
 *   datasets are never merged, which would duplicate categories, parties and entries.
 */
export type LinkPlan = 'resume' | 'upload' | 'download' | 'choose';

export async function planLink(db: Db, transport: Transport, accountId: string): Promise<LinkPlan> {
  if ((await getState(db, 'enabled')) === '1' && (await getState(db, 'account')) === accountId) return 'resume';
  const status = await transport.status();
  if (status.empty) return 'upload';
  return (await hasUserData(db)) ? 'choose' : 'download';
}

async function begin(db: Db, accountId: string, deviceId: string, cursor: number): Promise<void> {
  await setState(db, 'device', deviceId);
  await setState(db, 'account', accountId);
  await setState(db, 'cursor', String(cursor));
  await setState(db, 'enabled', '1');
}

/** First upload into an empty account: every local row is stamped and sent. */
export async function linkUpload(db: Db, transport: Transport, accountId: string, deviceId: string): Promise<SyncResult | null> {
  await unlink(db);
  await setState(db, 'device', deviceId);
  await enqueueAll(db);
  await begin(db, accountId, deviceId, 0);
  return syncNow(db, transport);
}

/** Replaces this device's data with the account's data. The app saves a local backup first. */
export async function linkDownload(db: Db, transport: Transport, accountId: string, deviceId: string): Promise<SyncResult | null> {
  await unlink(db);
  await clearLocalData(db);
  await begin(db, accountId, deviceId, 0);
  return syncNow(db, transport);
}

/**
 * Replaces the account's data with this device's data: the server marks every cloud row deleted (so other
 * devices delete them too), then this device uploads. Its clock first moves past the deletion time, so
 * its rows are newer than the deletions.
 */
export async function linkReplaceCloud(db: Db, transport: Transport, accountId: string, deviceId: string): Promise<SyncResult | null> {
  await unlink(db);
  const reset = await transport.reset();
  await advanceClock(db, reset.hlc + 1);
  await setState(db, 'device', deviceId);
  await enqueueAll(db);
  await begin(db, accountId, deviceId, reset.seq);
  return syncNow(db, transport);
}

/** Stops syncing (sign-out). Local data stays; the bookkeeping is reset so a later link starts clean. */
export async function unlink(db: Db): Promise<void> {
  await setState(db, 'enabled', '0');
  await setState(db, 'account', null);
  await setState(db, 'cursor', null);
  await setState(db, 'lastSyncAt', null);
  await clearOutbox(db);
  await db.execAsync(`DELETE FROM ${META}`);
}
