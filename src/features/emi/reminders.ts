import { replaceReminders, type Reminder } from '../../lib/notifications';
import { formatDate, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import { t } from '@mm/core/i18n';
import { getDb } from '../../db/client';
import { DEFAULT_SETTINGS } from '@mm/core/db/defaults';
import { listLoanDetails } from '@mm/core/features/emi/repo';
import { reminderDates } from '@mm/core/features/emi/logic';

/** How many upcoming unpaid EMIs per loan get reminders (keeps well under Android's alarm limit). */
const AHEAD = 2;

async function setting(key: string): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return Number(r?.value ?? DEFAULT_SETTINGS[key] ?? 0);
}

/** Rebuilds all EMI reminders from the database. Safe to call after any loan change. */
export async function rescheduleEmiReminders(): Promise<void> {
  const today = todayISO();
  const [hour, before] = await Promise.all([setting('reminderHour'), setting('emiRemindDaysBefore')]);
  const loans = await listLoanDetails(today, 7);
  const reminders: Reminder[] = [];
  for (const { loan, items } of loans) {
    if (!loan.remind || loan.closed) continue;
    const upcoming = items.filter((i) => i.balance > 0 && i.due_date >= today).slice(0, AHEAD);
    for (const i of upcoming) {
      for (const date of reminderDates(i.due_date, before, today)) {
        const onDay = date === i.due_date;
        reminders.push({
          date, hour,
          title: onDay ? t('emi.remindTodayTitle', { name: loan.name }) : t('emi.remindSoonTitle', { name: loan.name, days: before }),
          body: t('emi.remindBody', { amount: formatINR(i.balance), date: formatDate(i.due_date), seq: i.seq }),
        });
      }
    }
  }
  await replaceReminders('emi', reminders);
}
