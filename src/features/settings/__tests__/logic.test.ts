import {
  BackupError, attachmentName, autoBackupFileName, autoBackupsToDelete, backupCounts, buildBackup, collectAttachments, folderLabel,
  formatRecoveryCode, isAutoBackupDue, isValidPin, parseRecoveryCode, lockoutSeconds, nextSundays, orderTables, parseBackup, remapAttachments, shouldRelock,
} from '../logic';

describe('backup format', () => {
  const tables = {
    settings: [{ key: 'businessName', value: 'Rajasthan Kulfi Bhandar' }, { key: 'pinHash', value: 'secret' }, { key: 'appLock', value: 'on' }],
    transactions: [{ id: 'a', amount: 100, note: null }],
  };
  test('round trip; device-only settings (PIN, lock) are left out', () => {
    const b = buildBackup(tables, 5, '2026-12-03T10:00:00Z');
    const back = parseBackup(JSON.stringify(b), 5);
    expect(back.tables.settings).toEqual([{ key: 'businessName', value: 'Rajasthan Kulfi Bhandar' }]);
    expect(back.tables.transactions).toEqual(tables.transactions);
    expect(backupCounts(back).entries).toBe(1);
  });
  test('rejects other files and newer versions', () => {
    expect(() => parseBackup('not json', 5)).toThrow(BackupError);
    expect(() => parseBackup('{"app":"other","schema":1,"tables":{}}', 5)).toThrow('invalid');
    expect(() => parseBackup(JSON.stringify(buildBackup({}, 9, 'x')), 5)).toThrow('newer');
  });
  test('rejects unsafe table / column names and nested values', () => {
    const bad = (tables: unknown) => JSON.stringify({ app: 'money-manager', schema: 1, createdAt: 'x', tables });
    expect(() => parseBackup(bad({ 'x; DROP TABLE y': [] }), 5)).toThrow('invalid');
    expect(() => parseBackup(bad({ notes: [{ 'id) VALUES': 1 }] }), 5)).toThrow('invalid');
    expect(() => parseBackup(bad({ notes: [{ id: { a: 1 } }] }), 5)).toThrow('invalid');
    expect(() => parseBackup(bad({ notes: 'x' }), 5)).toThrow('invalid');
  });
  test('accepts a file saved with a byte-order mark and older schema', () => {
    expect(parseBackup('﻿' + JSON.stringify(buildBackup({ notes: [] }, 3, 'x')), 5).schema).toBe(3);
  });
  test('restore order puts parents first', () => {
    expect(orderTables(['notes', 'tenants', 'zzz', 'parties', 'rooms', 'party_entries'])).toEqual(['parties', 'party_entries', 'rooms', 'tenants', 'notes', 'zzz']);
  });
});

describe('weekly reminder', () => {
  test('next Sundays (Thursday 03/12/2026 → 06/12)', () => {
    expect(nextSundays('2026-12-03', 3)).toEqual(['2026-12-06', '2026-12-13', '2026-12-20']);
  });
  test('on a Sunday the next one is a week later', () => {
    expect(nextSundays('2026-12-06', 1)).toEqual(['2026-12-13']);
  });
});

describe('app lock', () => {
  test('PIN must be exactly 4 digits', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
  });
  test('relock only after the grace period in background', () => {
    expect(shouldRelock(null, 1e6)).toBe(false);
    expect(shouldRelock(0, 59_999)).toBe(false);
    expect(shouldRelock(0, 60_000)).toBe(true);
  });
  test('wrong PIN lockout grows', () => {
    expect(lockoutSeconds(4)).toBe(0);
    expect(lockoutSeconds(5)).toBe(30);
    expect(lockoutSeconds(10)).toBe(60);
    expect(lockoutSeconds(100)).toBe(900);
  });
});


describe('photos in backups', () => {
  const tables = {
    transactions: [{ id: 'a', attachment_uri: 'file:///data/user/0/app/files/attachments/lq3k9x2a.jpg' }, { id: 'b', attachment_uri: null }],
    tenants: [{ id: 't', id_proof_uri: 'file:///old/phone/attachments/idp1.png' }],
    party_entries: [{ id: 'p', attachment_uri: 'file:///elsewhere/photo.jpg' }],
    notes: [{ id: 'n', body: 'x/attachments/fake.jpg' }],
  };
  test('finds only our saved photos', () => {
    expect(attachmentName('file:///x/attachments/abc.jpg')).toBe('abc.jpg');
    expect(attachmentName('file:///x/attachments/../../etc.jpg')).toBeNull();
    expect(attachmentName('file:///x/other/abc.jpg')).toBeNull();
    expect(collectAttachments(tables)).toEqual(['idp1.png', 'lq3k9x2a.jpg']);
  });
  test('restored photos point at the new phone folder; missing ones and other tables untouched', () => {
    const out = remapAttachments(tables, 'file:///new/files/attachments/', new Set(['lq3k9x2a.jpg']));
    expect(out.transactions![0]!.attachment_uri).toBe('file:///new/files/attachments/lq3k9x2a.jpg');
    expect(out.tenants![0]!.id_proof_uri).toBe('file:///old/phone/attachments/idp1.png');
    expect(out.notes).toBe(tables.notes);
  });
  test('backup with unsafe photo names is refused', () => {
    const b = (files: unknown) => JSON.stringify({ app: 'money-manager', schema: 1, createdAt: 'x', tables: {}, files });
    expect(() => parseBackup(b({ '../evil.jpg': 'AAAA' }), 5)).toThrow('invalid');
    expect(() => parseBackup(b({ 'ok.jpg': 5 }), 5)).toThrow('invalid');
    expect(parseBackup(b({ 'ok1.jpg': 'AAAA' }), 5).files).toEqual({ 'ok1.jpg': 'AAAA' });
  });
});

describe('automatic backup', () => {
  test('daily: once per calendar day', () => {
    expect(isAutoBackupDue(null, '2026-12-03', 'daily')).toBe(true);
    expect(isAutoBackupDue('2026-12-03T22:00:00Z', '2026-12-03', 'daily')).toBe(false);
    expect(isAutoBackupDue('2026-12-02', '2026-12-03', 'daily')).toBe(true);
  });
  test('weekly: 7 days later', () => {
    expect(isAutoBackupDue('2026-11-27', '2026-12-03', 'weekly')).toBe(false);
    expect(isAutoBackupDue('2026-11-26', '2026-12-03', 'weekly')).toBe(true);
  });
  test('keeps the newest 7 automatic files and never touches other files', () => {
    const names = Array.from({ length: 9 }, (_, i) => autoBackupFileName(`2026-12-0${i + 1}`)).concat(['my-notes.json', 'MoneyManager-auto-x.txt']);
    expect(autoBackupsToDelete(names)).toEqual([autoBackupFileName('2026-12-02'), autoBackupFileName('2026-12-01')]);
  });
  test('readable folder name', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADownload%2FMoneyBackup')).toBe('Download/MoneyBackup');
  });
});

describe('cloud backup', () => {
  const key = 'ab12cd34'.repeat(8);
  test('recovery code round trip, tolerant of case, spaces and dashes', () => {
    const code = formatRecoveryCode(key);
    expect(code.split('-')).toHaveLength(8);
    expect(parseRecoveryCode(code)).toBe(key);
    expect(parseRecoveryCode(` ${code.toUpperCase().replace(/-/g, ' ')} `)).toBe(key);
  });
  test('wrong length or characters are refused', () => {
    expect(parseRecoveryCode(key.slice(0, 60))).toBeNull();
    expect(parseRecoveryCode('')).toBeNull();
    expect(parseRecoveryCode(key + 'ab')).toBeNull();
  });
});
