import { createMigratedDb, type TestDb } from '@mm/core/test/sqliteAdapter';

let db: TestDb;
// The settings store uses the app's db/client; the shared repositories use the core provider.
jest.mock('../../../db/client', () => ({ getDb: async () => db }));
jest.mock('@mm/core/db/adapter', () => ({ getDb: async () => db, setDbProvider: () => undefined }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('expo-file-system', () => require('../../../test/fakeFileSystem'));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));

/* eslint-disable import/first */
import { fakeFs, File } from '../../../test/fakeFileSystem';
import { useSettings } from '../store';
import { buildBackup, chooseAutoBackupFolder, restoreWithSafetyCopy, runAutoBackupIfDue } from '../backupFiles';
import { parseBackup } from '@mm/core/features/settings/logic';
import { insertTx } from '@mm/core/features/expenses/repo';
import * as dateLib from '@mm/core/lib/date';
/* eslint-enable import/first */

const PHOTO = 'file:///app/files/attachments/bill1.jpg';

beforeEach(async () => {
  fakeFs.reset();
  db = await createMigratedDb();
  await useSettings.getState().load();
  await new File(PHOTO).write('UEhPVE8=', { encoding: 'base64' });
  await insertTx({ type: 'expense', scope: 'business', amount: 50000, date: '2026-12-01', category_id: null, mode: 'cash', note: 'milk', attachment_uri: PHOTO });
});

test('photos travel inside the backup and come back on a new phone', async () => {
  const json = JSON.stringify(await buildBackup(true));
  expect(parseBackup(json, 5).files).toEqual({ 'bill1.jpg': 'UEhPVE8=' });

  // New phone: empty app storage, different photo folder path
  fakeFs.wipeApp();
  db = await createMigratedDb();
  await restoreWithSafetyCopy(parseBackup(json, 5));

  const row = await db.getFirstAsync<{ attachment_uri: string }>('SELECT attachment_uri FROM transactions');
  expect(row!.attachment_uri).toBe('file:///app/files/attachments/bill1.jpg');
  expect(await new File(row!.attachment_uri).base64()).toBe('UEhPVE8=');
});

test('photos are left out when switched off', async () => {
  expect((await buildBackup(false)).files).toBeUndefined();
});

test('automatic backup: off by default, runs once a day, keeps the newest 7', async () => {
  expect(await runAutoBackupIfDue()).toBe('skipped');
  expect(await chooseAutoBackupFolder()).toBe(true);
  await useSettings.getState().set('autoBackup', '1');
  expect(useSettings.getState().values.autoBackupDirName).toBe('Download/MM');

  const spy = jest.spyOn(dateLib, 'todayISO');
  for (let d = 1; d <= 9; d++) {
    spy.mockReturnValue(`2026-12-0${d}`);
    expect(await runAutoBackupIfDue()).toBe('done');
    expect(await runAutoBackupIfDue()).toBe('skipped'); // same day again
  }
  const names = [...fakeFs.files.keys()].filter((k) => k.startsWith('content://')).map((k) => k.split('/').pop()).sort();
  expect(names).toHaveLength(7);
  expect(names[0]).toBe('MoneyManager-auto-2026-12-03.json');
  const latest = parseBackup(fakeFs.files.get('content://tree/primary%3ADownload%2FMM/MoneyManager-auto-2026-12-09.json')!, 5);
  expect(latest.tables.transactions).toHaveLength(1);
  expect(latest.files).toEqual({ 'bill1.jpg': 'UEhPVE8=' });

  // Turned off -> nothing happens
  await useSettings.getState().set('autoBackup', '0');
  spy.mockReturnValue('2026-12-20');
  expect(await runAutoBackupIfDue()).toBe('skipped');
  spy.mockRestore();
});

test('a broken folder is reported, not crashed', async () => {
  await useSettings.getState().set('autoBackup', '1');
  await useSettings.getState().set('autoBackupDir', 'content://gone');
  const spy = jest.spyOn(File.prototype, 'write').mockRejectedValueOnce(new Error('no access'));
  expect(await runAutoBackupIfDue(true)).toBe('failed');
  expect(useSettings.getState().values.autoBackupError).toBe('1');
  spy.mockRestore();
});
