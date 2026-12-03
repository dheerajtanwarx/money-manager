import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { t } from '../../i18n';
import { exportData, restoreData, schemaVersion } from './backup';
import { parseBackup, type Backup } from './logic';

function backupDir(): Directory {
  const dir = new Directory(Paths.document, 'backups');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Writes a backup into the app's own folder (kept, newest 10) and returns the file. */
export async function saveBackupFile(label = 'backup'): Promise<File> {
  const data = await exportData();
  const stamp = data.createdAt.slice(0, 19).replace(/[:T]/g, '-');
  const file = new File(backupDir(), `money-manager_${label}_${stamp}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(data));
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

/** Saves the current data first (so a wrong restore can be undone), then restores. */
export async function restoreWithSafetyCopy(b: Backup): Promise<void> {
  await saveBackupFile('before-restore');
  await restoreData(b);
}
