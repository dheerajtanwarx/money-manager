import { addDays, d, type ISODate } from '../../lib/date';

/* ---------- backup file format ---------- */

export const BACKUP_APP_ID = 'money-manager';

/** Settings that belong to this phone and are never copied in or out of a backup. */
export const DEVICE_ONLY_SETTINGS: readonly string[] = [
  'appLock', 'pinHash', 'pinSalt', 'biometric', 'lastBackupAt', 'demoData',
  'autoBackup', 'autoBackupFreq', 'autoBackupDir', 'autoBackupDirName', 'lastAutoBackupAt', 'autoBackupError',
  'cloudSync', 'cloudSyncKey', 'lastCloudSyncAt', 'cloudSyncError', 'cloudResetPending',
];

export type Row = Record<string, string | number | null>;
/** `files`: photo file name -> base64 content (bills, ID proofs). Absent in backups made without photos. */
export interface Backup { app: typeof BACKUP_APP_ID; schema: number; createdAt: string; tables: Record<string, Row[]>; files?: Record<string, string> }

export function buildBackup(tables: Record<string, Row[]>, schema: number, createdAt: string): Backup {
  const out: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(tables)) {
    out[name] = name === 'settings' ? rows.filter((r) => !DEVICE_ONLY_SETTINGS.includes(String(r.key))) : rows;
  }
  return { app: BACKUP_APP_ID, schema, createdAt, tables: out };
}

export class BackupError extends Error {
  constructor(public readonly reason: 'invalid' | 'newer') { super(reason); }
}

/** Parses and checks a backup file. Throws BackupError('invalid') or ('newer' = made by a newer app version). */
export function parseBackup(text: string, currentSchema: number): Backup {
  let raw: unknown;
  try { raw = JSON.parse(text.replace(/^﻿/, '')); } catch { throw new BackupError('invalid'); }
  if (!raw || typeof raw !== 'object') throw new BackupError('invalid');
  const b = raw as Partial<Backup>;
  if (b.app !== BACKUP_APP_ID || typeof b.schema !== 'number' || !b.tables || typeof b.tables !== 'object') throw new BackupError('invalid');
  if (b.schema > currentSchema) throw new BackupError('newer');
  if (b.files !== undefined) {
    if (!b.files || typeof b.files !== 'object' || Array.isArray(b.files)) throw new BackupError('invalid');
    for (const [name, data] of Object.entries(b.files)) {
      if (!SAFE_FILE_NAME.test(name) || typeof data !== 'string') throw new BackupError('invalid');
    }
  }
  for (const [name, rows] of Object.entries(b.tables)) {
    if (!/^[a-z_]+$/.test(name) || !Array.isArray(rows)) throw new BackupError('invalid');
    for (const r of rows) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new BackupError('invalid');
      for (const [k, v] of Object.entries(r)) {
        if (!/^[a-z_]+$/.test(k) || !(v === null || typeof v === 'string' || typeof v === 'number')) throw new BackupError('invalid');
      }
    }
  }
  return b as Backup;
}

/** Counts shown before restoring, e.g. "312 entries · 4 staff". */
export function backupCounts(b: Backup): { entries: number; parties: number; workers: number; loans: number; tenants: number; photos: number } {
  const n = (t: string) => b.tables[t]?.length ?? 0;
  return { entries: n('transactions') + n('party_entries'), parties: n('parties'), workers: n('workers'), loans: n('loans'), tenants: n('tenants'), photos: Object.keys(b.files ?? {}).length };
}

/** Tables are restored parents-first so foreign keys line up. Unknown tables go last. */
export const RESTORE_ORDER: readonly string[] = [
  'settings', 'categories', 'parties', 'transactions', 'party_entries', 'debts', 'debt_payments',
  'workers', 'worker_payments', 'worker_leaves', 'worker_month_settlements',
  'loans', 'emi_installments', 'emi_payments', 'rooms', 'tenants', 'rent_entries', 'rent_payments', 'notes',
];

export function orderTables(names: readonly string[]): string[] {
  const rank = (n: string) => { const i = RESTORE_ORDER.indexOf(n); return i < 0 ? RESTORE_ORDER.length : i; };
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/* ---------- photos inside backups ---------- */

/** Photo file names are generated ids like "lq3k9x2a.jpg"; anything else is refused on restore. */
const SAFE_FILE_NAME = /^[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9]{1,5}$/;

/** Columns that hold a photo path, per table. */
export const ATTACHMENT_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  transactions: ['attachment_uri'], party_entries: ['attachment_uri'], debts: ['attachment_uri'], tenants: ['id_proof_uri'],
};

/** "file:///…/attachments/abc.jpg" -> "abc.jpg"; null for anything that is not one of our saved photos. */
export function attachmentName(uri: unknown): string | null {
  if (typeof uri !== 'string') return null;
  const m = /\/attachments\/([^/?#]+)$/.exec(uri);
  return m && SAFE_FILE_NAME.test(m[1]!) ? m[1]! : null;
}

export function collectAttachments(tables: Record<string, Row[]>): string[] {
  const names = new Set<string>();
  for (const [table, cols] of Object.entries(ATTACHMENT_COLUMNS)) {
    for (const row of tables[table] ?? []) for (const col of cols) { const n = attachmentName(row[col]); if (n) names.add(n); }
  }
  return [...names].sort();
}

/**
 * Points photo paths at this phone's photo folder (the app folder path differs between phones/installs).
 * Paths to photos that are not in the backup are left unchanged.
 */
export function remapAttachments(tables: Record<string, Row[]>, folderUri: string, available: ReadonlySet<string>): Record<string, Row[]> {
  const base = folderUri.replace(/\/+$/, '');
  const out: Record<string, Row[]> = {};
  for (const [table, rows] of Object.entries(tables)) {
    const cols = ATTACHMENT_COLUMNS[table];
    out[table] = !cols ? rows : rows.map((r) => {
      const copy = { ...r };
      for (const col of cols) { const n = attachmentName(r[col]); if (n && available.has(n)) copy[col] = `${base}/${n}`; }
      return copy;
    });
  }
  return out;
}

/* ---------- automatic backup ---------- */

export type AutoBackupFreq = 'daily' | 'weekly';
export const AUTO_BACKUP_PREFIX = 'MoneyManager-auto-';
export const AUTO_BACKUP_KEEP = 7;

/** Due when never done, or on a new day (daily) / 7+ days later (weekly). Dates are local YYYY-MM-DD. */
export function isAutoBackupDue(lastDate: string | null | undefined, today: string, freq: AutoBackupFreq): boolean {
  if (!lastDate) return true;
  const last = lastDate.slice(0, 10);
  if (freq === 'daily') return last < today;
  return addDays(last, 7) <= today;
}

export function autoBackupFileName(today: string): string {
  return `${AUTO_BACKUP_PREFIX}${today}.json`;
}

/** Automatic backup files to delete so only the newest `keep` remain. Other files in the folder are never touched. */
export function autoBackupsToDelete(names: readonly string[], keep = AUTO_BACKUP_KEEP): string[] {
  return names.filter((n) => n.startsWith(AUTO_BACKUP_PREFIX) && n.endsWith('.json')).sort().reverse().slice(keep);
}

/** "content://…/tree/primary%3ADownload%2FBackups" -> "Download/Backups". */
export function folderLabel(uri: string): string {
  const decoded = decodeURIComponent(uri.split('/tree/')[1] ?? uri.split('/').pop() ?? uri);
  const afterColon = decoded.includes(':') ? decoded.slice(decoded.lastIndexOf(':') + 1) : decoded;
  return afterColon.split('/document/')[0] || decoded;
}

/* ---------- weekly backup reminder ---------- */

/** The next `count` Sundays strictly after `today`. */
export function nextSundays(today: ISODate, count: number): ISODate[] {
  const dow = d(today).day(); // 0 = Sunday
  const first = addDays(today, dow === 0 ? 7 : 7 - dow);
  return Array.from({ length: count }, (_, i) => addDays(first, i * 7));
}

/* ---------- app lock ---------- */

export const PIN_LENGTH = 4;
export const LOCK_AFTER_MS = 60_000;

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/** Lock again when the app was in the background for longer than the grace period. */
export function shouldRelock(backgroundSince: number | null, now: number, graceMs = LOCK_AFTER_MS): boolean {
  return backgroundSince !== null && now - backgroundSince >= graceMs;
}

/** After 5 wrong PINs, wait 30 s; each further 5 doubles the wait (max 15 min). */
export function lockoutSeconds(failures: number): number {
  if (failures < 5) return 0;
  return Math.min(900, 30 * 2 ** (Math.floor(failures / 5) - 1));
}

/* ---------- cloud backup ---------- */

/** The sync key is 32 random bytes as 64 lowercase hex characters. */
export const SYNC_KEY_PATTERN = /^[0-9a-f]{64}$/;

/** Shown to the user in groups of 8, e.g. "ab12cd34-ef56…". */
export function formatRecoveryCode(key: string): string {
  return (key.match(/.{1,8}/g) ?? []).join('-');
}

/** Accepts a typed or pasted code (any case, with spaces / dashes). Returns the key, or null if it is not valid. */
export function parseRecoveryCode(input: string): string | null {
  const key = input.toLowerCase().replace(/[^0-9a-f]/g, '');
  return SYNC_KEY_PATTERN.test(key) ? key : null;
}

