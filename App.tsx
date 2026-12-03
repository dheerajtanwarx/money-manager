import React, { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Navigation } from './src/app/Navigation';
import { UndoToast, Txt } from './src/components';
import { getDb } from './src/db/client';
import { useSettings } from './src/features/settings/store';
import { useTheme } from './src/theme';

function Root() {
  const { c, isDark } = useTheme();
  const loadSettings = useSettings((s) => s.load);
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');

  useEffect(() => {
    getDb().then(loadSettings).then(() => setState('ready')).catch((e: unknown) => setState(e instanceof Error ? e : new Error(String(e))));
  }, [loadSettings]);

  if (state !== 'ready') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg, padding: 24 }}>
        {state === 'loading' ? <ActivityIndicator size="large" color={c.primary} /> : <Txt color={c.red}>{state.message}</Txt>}
      </View>
    );
  }
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Navigation />
      <UndoToast />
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
