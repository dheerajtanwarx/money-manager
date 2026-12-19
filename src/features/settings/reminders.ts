import { replaceReminders } from '../../lib/notifications';
import { todayISO } from '@mm/core/lib/date';
import { t } from '@mm/core/i18n';
import { settingNumber, useSettings } from './store';
import { nextSundays } from '@mm/core/features/settings/logic';
import { rescheduleEmiReminders } from '../emi/reminders';
import { rescheduleRentReminders } from '../rentals/reminders';

/** Sunday backup reminders for the next 8 weeks (rebuilt on every app start and settings change). */
export async function rescheduleBackupReminders(): Promise<void> {
  const v = useSettings.getState().values;
  if (v.backupReminderWeekly === '0') { await replaceReminders('backup', []); return; }
  const hour = settingNumber(v, 'reminderHour');
  await replaceReminders('backup', nextSundays(todayISO(), 8).map((date) => ({
    date, hour, title: t('settings.backupRemindTitle'), body: t('settings.backupRemindBody'),
  })));
}

export async function rescheduleAllReminders(): Promise<void> {
  await rescheduleEmiReminders();
  await rescheduleRentReminders();
  await rescheduleBackupReminders();
}
