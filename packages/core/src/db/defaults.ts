import type { Scope, TxType } from './types.ts';

/** Default categories seeded on first launch. Names are user-editable afterwards. */
export const DEFAULT_CATEGORIES: readonly { name: string; type: TxType; scope: Scope | null }[] = [
  ...['Groceries', 'Electricity', 'Water', 'Gas', 'School Fees', 'Medical', 'Travel', 'Other'].map((name) => ({ name, type: 'expense' as const, scope: 'home' as const })),
  ...['Raw Material', 'Transport', 'Rent', 'Repairs', 'Utilities', 'Other'].map((name) => ({ name, type: 'expense' as const, scope: 'business' as const })),
  ...['Sales', 'Rent', 'Salary', 'Other'].map((name) => ({ name, type: 'income' as const, scope: null })),
];

export const DEFAULT_SETTINGS: Readonly<Record<string, string>> = {
  theme: 'system',
  language: 'en',
  reminderHour: '9',
  emiRemindDaysBefore: '3',
  rentOverdueAfterDays: '3',
  dueSoonDays: '7',
  backupReminderWeekly: '1',
  backupPhotos: '1',
  autoBackup: '0',
  autoBackupFreq: 'daily',
  businessName: 'Rajasthan Kulfi Bhandar',
  openingBalance: '0',
  appLock: 'off',
  biometric: '1',
  demoData: '0',
};
