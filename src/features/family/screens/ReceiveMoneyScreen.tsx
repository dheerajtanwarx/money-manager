import React, { useLayoutEffect, useState } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, Chips, DateField, Field, SwitchRow, Txt, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO } from '@mm/core/lib/date';
import { evaluate } from '@mm/core/lib/calc';
import { toPaise } from '@mm/core/lib/money';
import type { PayMode } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { recordFamilyMoney } from '@mm/core/features/family/repo';

const MODES: readonly PayMode[] = ['cash', 'upi', 'bank', 'card'];

export function ReceiveMoneyScreen({ route, navigation }: RootScreenProps<'ReceiveMoney'>) {
  const { partyId, name } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [expr, setExpr] = useState('');
  const [keypad, setKeypad] = useState(true);
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState<PayMode>('cash');
  const [note, setNote] = useState('');
  const [needToReturn, setNeedToReturn] = useState(false);

  useLayoutEffect(() => { navigation.setOptions({ title: `${t('family.received')} · ${name}` }); }, [navigation, name]);

  const save = async () => {
    const v = evaluate(expr);
    if (v === null || v <= 0) { Alert.alert(t('form.amountRequired')); setKeypad(true); return; }
    await recordFamilyMoney({ partyId, amount: toPaise(v), date, mode, note: note.trim() || null, needToReturn });
    showToast(t('common.saved'));
    navigation.goBack();
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg + 2 }} keyboardShouldPersistTaps="handled">
        <AmountDisplay expr={expr} active={keypad} tone="in" onPress={() => { Keyboard.dismiss(); setKeypad(true); }} />
        <SwitchRow label={t('family.needToReturn')} hint={t('family.needToReturnHint')} value={needToReturn} onChange={setNeedToReturn} />
        <DateField label={t('common.date')} value={date} onChange={setDate} />
        {!needToReturn ? (
          <View style={{ gap: spacing.sm }}>
            <Txt variant="muted" style={{ fontWeight: '500' }}>{t('common.mode')}</Txt>
            <Chips options={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))} value={mode} onChange={setMode} />
          </View>
        ) : null}
        <Field label={t('common.note')} value={note} onChangeText={setNote} onFocus={() => setKeypad(false)} />
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind="green" label={t('common.save')} onPress={() => void save()} />
        {keypad ? <AmountKeypad expr={expr} onChange={setExpr} /> : null}
      </View>
    </SafeAreaView>
  );
}
