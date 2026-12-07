import * as Crypto from 'expo-crypto';
import * as Network from 'expo-network';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { getDb } from '../../db/client';
import { clearOutbox, enqueueAll, pendingCount, readOutbox } from '../../db/sync';
import { schemaVersion } from './backup';
import { restoreWithSafetyCopy } from './backupFiles';
import { parseBackup, parseRecoveryCode, type Backup } from './logic';
import { useSettings } from './store';

/**
 * Live cloud sync (phone → MongoDB). The phone's SQLite stays the source of truth and works fully offline.
 * Every change is queued in `sync_outbox` (see db/sync.ts) and sent to our sync server (see /server)
 * about a second later when online, or as soon as the internet comes back. The server writes it to
 * MongoDB, one document per row. The phone never sees the database password, only its own random key.
 */

const SYNC_URL = (process.env.EXPO_PUBLIC_SYNC_URL ?? '').replace(/\/+$/, '');
const TIMEOUT_MS = 30_000;
const DEBOUNCE_MS = 800;

export class CloudError extends Error {
  constructor(public readonly reason: 'notConfigured' | 'offline' | 'badCode' | 'notFound' | 'server') { super(reason); }
}

export function cloudConfigured(): boolean {
  return SYNC_URL.length > 0;
}

/** Returns this phone's sync key, creating it the first time. */
export async function ensureSyncKey(): Promise<string> {
  const s = useSettings.getState();
  const existing = s.values.cloudSyncKey;
  if (existing && parseRecoveryCode(existing)) return existing;
  const key = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  await s.set('cloudSyncKey', key);
  return key;
}

async function isOnline(): Promise<boolean> {
  try {
    const n = await Network.getNetworkStateAsync();
    return n.isConnected !== false && n.isInternetReachable !== false;
  } catch {
    return true; // Unknown: just try; the request fails quickly if there is no network.
  }
}

async function call(method: 'GET' | 'POST' | 'DELETE', path: string, key: string, body?: unknown): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${SYNC_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- live pending count for the Settings screen ---------- */

type PendingListener = (n: number) => void;
const pendingListeners = new Set<PendingListener>();
export function onPendingChange(fn: PendingListener): () => void {
  pendingListeners.add(fn);
  void getDb().then(pendingCount).then(fn).catch(() => undefined);
  return () => { pendingListeners.delete(fn); };
}
async function publishPending(): Promise<void> {
  if (!pendingListeners.size) return;
  const n = await pendingCount(await getDb());
  for (const fn of pendingListeners) fn(n);
}

/* ---------- sending ---------- */

let running = false;
let again = false;

/**
 * Sends every queued change, in batches, until the queue is empty. Skips quietly when sync is off or the
 * phone is offline (changes stay queued). Failures are saved as an error shown in Settings; the app keeps working.
 */
export async function runCloudSync(): Promise<'done' | 'skipped' | 'failed'> {
  const s = useSettings.getState();
  if (s.values.cloudSync !== '1' || !cloudConfigured()) return 'skipped';
  if (running) { again = true; return 'skipped'; }
  running = true;
  try {
    const db = await getDb();
    if (!(await pendingCount(db)) && s.values.cloudResetPending !== '1') return 'skipped';
    if (!(await isOnline())) return 'skipped';
    const key = await ensureSyncKey();
    // First upload (or sync turned back on): empty this phone's cloud copy so it mirrors the phone exactly.
    if (s.values.cloudResetPending === '1') {
      const res = await call('DELETE', '/v1/data', key);
      if (!res.ok) throw new CloudError('server');
      await s.set('cloudResetPending', '0');
    }
    const schema = await schemaVersion();
    do {
      again = false;
      for (;;) {
        const { seqs, changes } = await readOutbox(db);
        if (!seqs.length) break;
        const res = await call('POST', '/v1/changes', key, { schema, changes });
        if (!res.ok) throw new CloudError('server');
        await clearOutbox(db, seqs);
        void publishPending();
      }
    } while (again);
    await s.set('lastCloudSyncAt', new Date().toISOString());
    if (s.values.cloudSyncError) await s.set('cloudSyncError', '');
    return 'done';
  } catch {
    await s.set('cloudSyncError', '1');
    return 'failed';
  } finally {
    running = false;
    void publishPending().catch(() => undefined);
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Sends soon; several quick changes (e.g. a restore) go out together. */
export function scheduleCloudSync(delay = DEBOUNCE_MS): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void runCloudSync(); }, delay);
}

/** Starts live sending: reacts to every new queued change. Returns a function that stops it. */
export function startLiveSync(): () => void {
  let sub: { remove: () => void } | null = null;
  try {
    sub = addDatabaseChangeListener((e) => {
      // Any change (the outbox is filled by triggers in the same statement) means there may be something to send.
      if (useSettings.getState().values.cloudSync === '1' && e.tableName !== 'settings') scheduleCloudSync();
    });
  } catch {
    // Change events are not available on every platform; the app-open, network and timer triggers still run.
  }
  scheduleCloudSync(0);
  return () => sub?.remove();
}

/** Turns live sync on (queues all existing data for the first upload) or off. */
export async function setCloudSync(on: boolean): Promise<void> {
  const s = useSettings.getState();
  const db = await getDb();
  if (!on) {
    await s.set('cloudSync', '0');
    await clearOutbox(db);
    void publishPending();
    return;
  }
  await ensureSyncKey();
  await s.set('cloudSync', '1');
  await s.set('cloudResetPending', '1');
  await enqueueAll(db);
  void publishPending();
  scheduleCloudSync(0);
}

/* ---------- restore ---------- */

/** Downloads everything synced under a recovery code and checks it. Throws CloudError or BackupError. */
export async function fetchCloudBackup(code: string): Promise<{ key: string; backup: Backup }> {
  if (!cloudConfigured()) throw new CloudError('notConfigured');
  const key = parseRecoveryCode(code);
  if (!key) throw new CloudError('badCode');
  if (!(await isOnline())) throw new CloudError('offline');
  let res: Response;
  try { res = await call('GET', '/v1/snapshot', key); } catch { throw new CloudError('offline'); }
  if (res.status === 404) throw new CloudError('notFound');
  if (!res.ok) throw new CloudError('server');
  return { key, backup: parseBackup(await res.text(), await schemaVersion()) };
}

/**
 * Replaces this phone's data with the cloud copy (a local safety copy is saved first), then keeps
 * syncing live to the same cloud copy. The cloud already matches, so nothing needs re-sending.
 */
export async function restoreFromCloud(key: string, backup: Backup): Promise<void> {
  const s = useSettings.getState();
  await s.set('cloudSync', '0'); // no queueing while the data is replaced
  await restoreWithSafetyCopy(backup);
  await clearOutbox(await getDb());
  await s.set('cloudSyncKey', key);
  await s.set('cloudResetPending', '0');
  await s.set('cloudSyncError', '');
  await s.set('cloudSync', '1');
  void publishPending();
}
