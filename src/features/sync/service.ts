import * as Network from 'expo-network';
import { addDatabaseChangeListener } from 'expo-sqlite';
import { create } from 'zustand';
import { linkDownload, linkReplaceCloud, linkUpload, planLink, syncInfo, syncNow, unlink, type LinkPlan } from '@mm/core/sync/engine';
import { pendingCount } from '@mm/core/sync/local';
import { syncAllTenants } from '@mm/core/features/rentals/repo';
import { getDb } from '../../db/client';
import { ApiError, deviceId } from '../account/api';
import { useAccount } from '../account/store';
import { saveBackupFile } from '../settings/backupFiles';
import { rescheduleAllReminders } from '../settings/reminders';
import { useSettings } from '../settings/store';
import { transport } from './transport';

/**
 * Live sync on the phone. SQLite stays the source of truth and works fully offline; every change is
 * queued by triggers (@mm/core/sync/local) and sent about a second later when online, or as soon as the
 * internet is back. Each round also fetches what other devices (or the web) changed.
 */

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade';

interface SyncState {
  status: SyncStatus;
  pending: number;
  lastSyncAt: string | null;
  /** Bumped whenever pulled changes touched local data, so open screens can reload. */
  dataVersion: number;
}

export const useSync = create<SyncState>(() => ({ status: 'off', pending: 0, lastSyncAt: null, dataVersion: 0 }));

const DEBOUNCE_MS = 800;

async function isOnline(): Promise<boolean> {
  try {
    const n = await Network.getNetworkStateAsync();
    return n.isConnected !== false && n.isInternetReachable !== false;
  } catch {
    return true; // Unknown: just try; the request fails quickly if there is no network.
  }
}

export async function refreshSyncState(): Promise<void> {
  const info = await syncInfo(await getDb());
  const linked = info.enabled && info.account === useAccount.getState().account?.id;
  useSync.setState((s) => ({
    pending: info.pending,
    lastSyncAt: info.lastSyncAt,
    status: !linked ? 'off' : s.status === 'off' ? 'idle' : s.status,
  }));
}

/** After pulled changes: reload settings, add rent periods that started, refresh reminders and open screens. */
async function afterDataChanged(tables: readonly string[]): Promise<void> {
  if (!tables.length) return;
  if (tables.includes('settings')) await useSettings.getState().load();
  if (tables.some((t) => t === 'tenants' || t === 'rent_entries' || t === 'party_entries')) await syncAllTenants().catch(() => undefined);
  void rescheduleAllReminders().catch(() => undefined);
  useSync.setState((s) => ({ dataVersion: s.dataVersion + 1 }));
}

let running = false;
let again = false;

/**
 * One sync round. Skips quietly when signed out, not linked or offline (changes stay queued).
 * Signing out keeps the link, so changes made meanwhile are sent when the same account signs in again;
 * they are never sent to a different account.
 */
export async function runSync(): Promise<'done' | 'skipped' | 'failed'> {
  const account = useAccount.getState().account;
  if (!account) { await refreshSyncState(); return 'skipped'; }
  if (running) { again = true; return 'skipped'; }
  running = true;
  try {
    const db = await getDb();
    const info = await syncInfo(db);
    if (!info.enabled || info.account !== account.id) { useSync.setState({ status: 'off' }); return 'skipped'; }
    if (!(await isOnline())) { useSync.setState({ status: 'offline' }); return 'skipped'; }
    useSync.setState({ status: 'syncing' });
    do {
      again = false;
      const r = await syncNow(db, transport);
      if (r) await afterDataChanged(r.tables);
    } while (again);
    useSync.setState({ status: 'idle' });
    return 'done';
  } catch (e) {
    const status: SyncStatus = e instanceof ApiError && e.code === 'upgrade_required' ? 'upgrade'
      : e instanceof ApiError && e.code === 'network' ? 'offline' : 'error';
    useSync.setState({ status });
    return 'failed';
  } finally {
    running = false;
    await refreshSyncState().catch(() => undefined);
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Sends soon; several quick changes go out together. */
export function scheduleSync(delay = DEBOUNCE_MS): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void runSync(); }, delay);
}

/** Reacts to every local change. Returns a function that stops listening. */
export function startLiveSync(): () => void {
  let sub: { remove: () => void } | null = null;
  try {
    sub = addDatabaseChangeListener((e) => {
      // The outbox is filled by triggers in the same statement as the change itself.
      if (e.tableName === 'sync_outbox') {
        void getDb().then(pendingCount).then((pending) => useSync.setState({ pending })).catch(() => undefined);
        scheduleSync();
      }
    });
  } catch {
    // Change events are not available on every platform; app-open, network and timer triggers still run.
  }
  void refreshSyncState().catch(() => undefined);
  scheduleSync(0);
  return () => sub?.remove();
}

/* ---------- linking after sign-in ---------- */

/** Decides how this phone joins the signed-in account and does it, unless the user has to choose. */
export async function linkSignedInAccount(): Promise<LinkPlan> {
  const account = useAccount.getState().account;
  if (!account) throw new Error('not signed in');
  const db = await getDb();
  const plan = await planLink(db, transport, account.id);
  if (plan === 'upload') await linkUpload(db, transport, account.id, await deviceId());
  if (plan === 'download') await downloadCloudData();
  if (plan !== 'choose') await runSync();
  return plan;
}

/** Replaces this phone's data with the account's data. A backup file of the current data is saved first. */
export async function downloadCloudData(): Promise<void> {
  const account = useAccount.getState().account;
  if (!account) throw new Error('not signed in');
  const db = await getDb();
  await saveBackupFile('before-cloud-download', false);
  const r = await linkDownload(db, transport, account.id, await deviceId());
  await useSettings.getState().load();
  await afterDataChanged(r?.tables.length ? r.tables : ['settings']);
  await refreshSyncState();
}

/** Replaces the account's data (on every device) with this phone's data. */
export async function replaceCloudData(): Promise<void> {
  const account = useAccount.getState().account;
  if (!account) throw new Error('not signed in');
  await linkReplaceCloud(await getDb(), transport, account.id, await deviceId());
  await refreshSyncState();
}

/** After the account was deleted: this phone keeps its data and stops syncing. */
export async function stopSync(): Promise<void> {
  await unlink(await getDb());
  await refreshSyncState();
}
