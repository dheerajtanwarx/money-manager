import { t } from '@mm/core/i18n';
import { formatDateTime } from '@mm/core/lib/date';
import type { SyncStatus } from './service';

/** One line for Settings / Account, e.g. "Synced · 19/12/2026 · 10:42 AM" or "3 changes waiting for internet". */
export function syncLabel(s: { status: SyncStatus; pending: number; lastSyncAt: string | null }): string {
  switch (s.status) {
    case 'off': return t('sync.off');
    case 'syncing': return t('sync.syncing');
    case 'offline': return s.pending ? t('sync.offlinePending', { n: s.pending }) : t('sync.offline');
    case 'error': return t('sync.error');
    case 'upgrade': return t('sync.upgrade');
    case 'idle':
      if (s.pending) return t('sync.pending', { n: s.pending });
      return s.lastSyncAt ? t('sync.synced', { date: formatDateTime(s.lastSyncAt) }) : t('sync.waiting');
  }
}
