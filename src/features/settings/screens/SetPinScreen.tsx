import React, { useState } from 'react';
import { View } from 'react-native';
import { Txt, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import type { RootScreenProps } from '../../../app/types';
import { PIN_LENGTH } from '@mm/core/features/settings/logic';
import { setPin } from '../lock';
import { PinPad } from '../components/PinPad';

export function SetPinScreen({ navigation }: RootScreenProps<'SetPin'>) {
  const { c } = useTheme();
  const toast = useToast((s) => s.show);
  const [first, setFirst] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onChange = async (v: string) => {
    setValue(v);
    setError(null);
    if (v.length < PIN_LENGTH) return;
    if (first === null) { setFirst(v); setValue(''); return; }
    if (v !== first) { setFirst(null); setValue(''); setError(t('lock.mismatch')); return; }
    await setPin(v);
    toast(t('lock.pinSet'));
    navigation.goBack();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: spacing.xl, gap: spacing.xl }}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Txt variant="heading">{first === null ? t('lock.newPin') : t('lock.confirmPin')}</Txt>
        <Txt color={c.red} bold style={{ minHeight: 22 }} accessibilityLiveRegion="polite">{error ?? ''}</Txt>
      </View>
      <PinPad value={value} onChange={(v) => void onChange(v)} />
    </View>
  );
}
