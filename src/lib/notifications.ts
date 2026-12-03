import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';

export const REMINDER_CHANNEL = 'reminders';

/** Call once at start-up: show reminders even when the app is open, and create the Android channel. */
export async function setupNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: 'Payment reminders',
      importance: AndroidImportance.HIGH,
    });
  }
}

export async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export interface Reminder { date: string; hour: number; title: string; body: string }

/**
 * Replaces every scheduled reminder of one kind (e.g. 'emi', 'rent') with a fresh set.
 * Rebuilding from the database each time keeps reminders correct after edits, payments and deletes.
 */
export async function replaceReminders(kind: string, reminders: readonly Reminder[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter((n) => (n.content.data as { kind?: string } | null)?.kind === kind)
    .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  if (reminders.length === 0 || !(await ensurePermission())) return;
  const now = Date.now();
  for (const r of reminders) {
    const [y, m, d] = r.date.split('-').map(Number);
    const at = new Date(y!, m! - 1, d!, r.hour, 0, 0);
    if (at.getTime() <= now) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: r.title, body: r.body, data: { kind } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: REMINDER_CHANNEL },
    });
  }
}
