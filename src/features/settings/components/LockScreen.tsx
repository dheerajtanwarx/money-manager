import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { useSettings } from '../store';
import { authenticate, biometricAvailable, useLock, verifyPin } from '../lock';
import { PIN_LENGTH } from '@mm/core/features/settings/logic';
import { PinPad } from './PinPad';

/** Covers the whole app until the PIN (or fingerprint) is entered. */
export function LockScreen() {
  const { c } = useTheme();
  const business = useSettings((s) => s.values.businessName);
  const useBio = useSettings((s) => s.values.biometric !== '0');
  const { unlock, fail } = useLock();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [bio, setBio] = useState(false);
  const [waiting, setWaiting] = useState(0);

  const tryBio = useCallback(async () => { if (await authenticate(false)) unlock(); }, [unlock]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const ok = useBio && (await biometricAvailable());
      if (!alive) return;
      setBio(ok);
      if (ok) await tryBio();
    })();
    return () => { alive = false; };
  }, [useBio, tryBio]);

  useEffect(() => {
    if (waiting <= 0) return;
    const id = setTimeout(() => setWaiting((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [waiting]);
  const secondsLeft = () => Math.max(0, Math.ceil((useLock.getState().blockedUntil - Date.now()) / 1000));

  const onChange = async (v: string) => {
    setPin(v);
    setError(null);
    if (v.length < PIN_LENGTH) return;
    if (secondsLeft() > 0) { setPin(''); setWaiting(secondsLeft()); return; }
    if (await verifyPin(v)) { unlock(); return; }
    fail();
    setWaiting(secondsLeft());
    setPin('');
    setError(t('lock.wrongPin'));
  };

  return (
    <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: c.brand, zIndex: 1000, justifyContent: 'center', padding: spacing.xl, gap: spacing.xl }]}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Icon name="lock" color={c.onBrand} size={40} />
        <Txt variant="heading" color={c.onBrand} style={{ textAlign: 'center' }}>{business}</Txt>
        <Txt color={c.brandMuted}>{t('lock.enterPin')}</Txt>
        <Txt color={c.tabIndicator} bold style={{ minHeight: 22 }} accessibilityLiveRegion="polite">
          {waiting > 0 ? t('lock.tryAgainIn', { s: waiting }) : error ?? ''}
        </Txt>
      </View>
      <PinPad value={pin} onChange={(v) => void onChange(v)} disabled={waiting > 0} onColor={c.onBrand}
        extra={bio ? { icon: 'fingerprint', label: t('lock.useFingerprint'), onPress: () => void tryBio() } : undefined} />
      <Pressable onPress={async () => { if (await authenticate(true)) unlock(); }} accessibilityRole="button" hitSlop={10} style={{ alignSelf: 'center', padding: spacing.sm }}>
        <Txt color={c.onBrand} style={{ textDecorationLine: 'underline' }}>{t('lock.forgot')}</Txt>
      </Pressable>
    </SafeAreaView>
  );
}
