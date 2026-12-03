import { BackupError, buildBackup, backupCounts, isValidPin, lockoutSeconds, nextSundays, orderTables, parseBackup, shouldRelock } from '../logic';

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
