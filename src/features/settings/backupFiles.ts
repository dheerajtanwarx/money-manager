import dayjs from 'dayjs';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { t } from '@mm/core/i18n';
import { todayISO } from '@mm/core/lib/date';
import { exportData, restoreData, schemaVersion } from '@mm/core/features/settings/backup';
import {
  autoBackupFileName, autoBackupsToDelete, collectAttachments, folderLabel, isAutoBackupDue, parseBackup, remapAttachments,
  type AutoBackupFreq, type Backup,
} from '@mm/core/features/settings/logic';
import { useSettings } from './store';

function ensureDir(dir: Directory): Directory {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}
const backupDir = () => ensureDir(new Directory(Paths.document, 'backups'));
const photosDir = () => ensureDir(new Directory(Paths.document, 'attachments'));

export function includePhotos(): boolean {
  return useSettings.getState().values.backupPhotos !== '0';
}

/** All data, plus every bill / ID photo (as base64) when `withPhotos` is on. Missing photo files are skipped. */
export async function buildBackup(withPhotos = includePhotos()): Promise<Backup> {
  const data = await exportData();
  if (!withPhotos) return data;
  const files: Record<string, string> = {};
  const dir = photosDir();
  for (const name of collectAttachments(data.tables)) {
    const f = new File(dir, name);
    if (f.exists) files[name] = await f.base64();
  }
  return { ...data, files };
}

/** Writes a backup into the app's own folder (newest 10 kept) and returns the file. */
export async function saveBackupFile(label = 'backup', withPhotos = includePhotos()): Promise<File> {
  const data = await buildBackup(withPhotos);
  const stamp = data.createdAt.slice(0, 19).replace(/[:T]/g, '-');
  const file = new File(backupDir(), `money-manager_${label}_${stamp}.json`);
  if (file.exists) file.delete();
  file.create();
  await file.write(JSON.stringify(data));
  const old = backupDir().list().filter((f): f is File => f instanceof File && f.name.endsWith('.json'))
    .sort((a, b) => (a.name < b.name ? 1 : -1)).slice(10);
  for (const f of old) f.delete();
  return file;
}

/** Back up and open the share sheet (Google Drive, WhatsApp to yourself, email…). */
export async function backupAndShare(): Promise<void> {
  const file = await saveBackupFile();
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: t('settings.backupShareTitle'), UTI: 'public.json' });
}

/** Lets the user pick a backup file; returns it parsed and checked, or null if cancelled. */
export async function pickBackup(): Promise<Backup | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  const text = await new File(res.assets[0].uri).text();
  return parseBackup(text, await schemaVersion());
}

/**
 * Saves the current data first (so a wrong restore can be undone), puts the backup's photos into
 * this phone's photo folder, points the entries at them, then restores. Existing photos are kept.
 */
export async function restoreWithSafetyCopy(b: Backup): Promise<void> {
  await saveBackupFile('before-restore', false);
  const dir = photosDir();
  const written = new Set<string>();
  for (const [name, base64] of Object.entries(b.files ?? {})) {
    const f = new File(dir, name);
    if (!f.exists) f.create();
    await f.write(base64, { encoding: 'base64' });
    written.add(name);
  }
  await restoreData({ ...b, tables: remapAttachments(b.tables, dir.uri, written) });
}

/* ---------- automatic backup ---------- */

/** Opens the system folder picker. Returns false if cancelled. */
export async function chooseAutoBackupFolder(): Promise<boolean> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return false;
  }
  const s = useSettings.getState();
  await s.set('autoBackupDir', dir.uri);
  await s.set('autoBackupDirName', folderLabel(dir.uri));
  await s.set('autoBackupError', '');
  return true;
}

let running = false;

/**
 * Runs when the app opens or comes back to the screen: if automatic backup is on and a backup is due
 * (daily / weekly), writes one into the chosen folder and keeps the newest 7 there.
 * Any failure (e.g. the folder was deleted) is saved as an error shown in Settings; the app keeps working.
 */
export async function runAutoBackupIfDue(force = false): Promise<'done' | 'skipped' | 'failed'> {
  const s = useSettings.getState();
  const v = s.values;
  if (running || v.autoBackup !== '1' || !v.autoBackupDir) return 'skipped';
  const today = todayISO();
  const freq: AutoBackupFreq = v.autoBackupFreq === 'weekly' ? 'weekly' : 'daily';
  if (!force && !isAutoBackupDue(v.lastAutoBackupAt, today, freq)) return 'skipped';
  running = true;
  try {
    const json = JSON.stringify(await buildBackup());
    const folder = new Directory(v.autoBackupDir);
    const name = autoBackupFileName(today);
    const existing = folder.list().find((f) => f instanceof File && f.name === name);
    if (existing instanceof File) existing.delete();
    const file = folder.createFile(name, 'application/json');
    await file.write(json);
    const names = folder.list().filter((f): f is File => f instanceof File).map((f) => f.name);
    for (const old of autoBackupsToDelete(names)) {
      const f = folder.list().find((x) => x instanceof File && x.name === old);
      if (f instanceof File) f.delete();
    }
    // Local date + time (e.g. 2026-12-03T00:30:00+05:30) so the once-a-day check uses the phone's date, not UTC.
    await s.set('lastAutoBackupAt', today + dayjs().format('THH:mm:ssZ'));
    await s.set('autoBackupError', '');
    return 'done';
  } catch {
    await s.set('autoBackupError', '1');
    return 'failed';
  } finally {
    running = false;
  }
}
