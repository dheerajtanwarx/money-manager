import { replaceReminders, type Reminder } from '../../lib/notifications';
import { addDays, formatDate, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import { t } from '@mm/core/i18n';
import { getDb } from '../../db/client';
import { DEFAULT_SETTINGS } from '@mm/core/db/defaults';
import { allTenantDetails } from '@mm/core/features/rentals/repo';
import { currentPeriod } from '@mm/core/features/rentals/logic';

async function setting(key: string): Promise<number> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return Number(r?.value ?? DEFAULT_SETTINGS[key] ?? 0);
}

/**
 * For each active tenant: a reminder on the next rent due day, and a "still unpaid" reminder
 * X days after the due date for any rent not yet fully paid. Rebuilt from the database each time.
 */
export async function rescheduleRentReminders(): Promise<void> {
  const today = todayISO();
  const [hour, after] = await Promise.all([setting('reminderHour'), setting('rentOverdueAfterDays')]);
  const details = await allTenantDetails(today, after);
  const reminders: Reminder[] = [];
  for (const d of details) {
    const tn = d.tenant;
    if (!tn.active) continue;
    const roomName = d.room?.name ?? '';
    // Next due date (the next period start after today, or today if a period starts today).
    const cur = currentPeriod(tn.move_in, today);
    const nextDue = cur.start === today ? today : addDays(cur.end, 1);
    if (!tn.move_out || nextDue <= tn.move_out) {
      reminders.push({ date: nextDue, hour, title: t('rent.remindDueTitle', { name: tn.name }), body: t('rent.remindDueBody', { room: roomName, amount: formatINR(tn.rent) }) });
    }
    for (const c of d.charges) {
      if (c.balance <= 0) continue;
      const late = addDays(c.date, after + 1);
      if (late >= today) {
        reminders.push({ date: late, hour, title: t('rent.remindLateTitle', { name: tn.name }), body: t('rent.remindLateBody', { amount: formatINR(c.balance), date: formatDate(c.date) }) });
      }
    }
  }
  await replaceReminders('rent', reminders);
}
