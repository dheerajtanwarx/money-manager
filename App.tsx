import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Navigation } from './src/app/Navigation';
import { UndoToast, Txt } from './src/components';
import { getDb } from './src/db/client';
import { useSettings } from './src/features/settings/store';
import { useTheme } from './src/theme';
import { setupNotifications } from './src/lib/notifications';
import { syncAllTenants } from './src/features/rentals/repo';
import { rescheduleAllReminders } from './src/features/settings/reminders';
import { lockEnabled, useLock } from './src/features/settings/lock';
import { shouldRelock } from './src/features/settings/logic';
import { LockScreen } from './src/features/settings/components/LockScreen';
import { runAutoBackupIfDue } from './src/features/settings/backupFiles';

function Root() {
  const { c } = useTheme();
  const loadSettings = useSettings((s) => s.load);
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');
  const locked = useLock((s) => s.locked);
  // Changing the language re-creates the screens so every title and label switches at once.
  const language = useSettings((s) => s.values.language);

  useEffect(() => {
    getDb().then(loadSettings).then(() => {
      if (lockEnabled()) useLock.getState().lock();
      setState('ready');
      // Refresh reminders in the background (dates may have passed since the last launch).
      // Post any rent periods that started since the last launch, then refresh reminders.
      void syncAllTenants()
        .then(setupNotifications)
        .then(rescheduleAllReminders)
        .catch(() => undefined)
        // Automatic backup (if switched on and due) after everything else has loaded.
        .finally(() => { setTimeout(() => void runAutoBackupIfDue(), 3000); });
    }).catch((e: unknown) => setState(e instanceof Error ? e : new Error(String(e))));
  }, [loadSettings]);

  // Lock again after a minute in the background.
  useEffect(() => {
    let since: number | null = null;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') since = Date.now();
      else if (next === 'active') {
        if (lockEnabled() && shouldRelock(since, Date.now())) useLock.getState().lock();
        since = null;
        void runAutoBackupIfDue();
      }
    });
    return () => sub.remove();
  }, []);

  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg, padding: 24 }}>
        {state === 'loading' ? <ActivityIndicator size="large" color={c.primary} /> : <Txt color={c.red}>{state.message}</Txt>}
      </View>
    );
  }
  return (
    <>
      <StatusBar style="light" />
      <Navigation key={language} />
      <UndoToast />
      {locked ? <LockScreen /> : null}
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}
