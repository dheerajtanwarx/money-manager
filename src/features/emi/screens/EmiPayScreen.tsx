import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, Card, Chips, DateField, EntryRow, Field, Txt, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { formatDate, todayISO } from '@mm/core/lib/date';
import { evaluate } from '@mm/core/lib/calc';
import { formatINR, toPaise, toRupees } from '@mm/core/lib/money';
import type { EmiPayment, PayMode } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteEmiPayment, loanDetail, payEmi, restoreEmiPayment, type LoanDetail } from '@mm/core/features/emi/repo';
import { rescheduleEmiReminders } from '../reminders';

const MODES: readonly PayMode[] = ['bank', 'upi', 'cash', 'card'];

export function EmiPayScreen({ route, navigation }: RootScreenProps<'EmiPay'>) {
  const { loanId, seq } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [d, setD] = useState<LoanDetail | null>(null);
  const [expr, setExpr] = useState('');
  const [keypad, setKeypad] = useState(true);
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState<PayMode>('bank');
  const [note, setNote] = useState('');

  const load = async () => {
    const x = await loanDetail(loanId, todayISO(), 7);
    setD(x);
  };

  useEffect(() => {
    let alive = true;
    void (async () => {
      const x = await loanDetail(loanId, todayISO(), 7);
      if (!alive) return;
      setD(x);
      const it = x?.items.find((i) => i.seq === seq);
      if (it && it.balance > 0) setExpr(String(toRupees(it.balance)));
      else setKeypad(false);
    })();
    return () => { alive = false; };
  }, [loanId, seq]);

  useLayoutEffect(() => { navigation.setOptions({ title: t('emi.payTitle', { seq }) }); }, [navigation, seq]);

  const item = d?.items.find((i) => i.seq === seq);
  const value = evaluate(expr) ?? 0;
  const overflow = item ? toPaise(value) - item.balance : 0;

  const save = async () => {
    if (!d || value <= 0) { Alert.alert(t('form.amountRequired')); setKeypad(true); return; }
    await payEmi(d, seq, toPaise(value), date, mode, note.trim() || null);
    void rescheduleEmiReminders();
    showToast(t('common.saved'));
    navigation.goBack();
  };

  const removePayment = async (p: EmiPayment) => {
    if (!(await confirmDelete())) return;
    const row = await deleteEmiPayment(p.id);
    await load();
    void rescheduleEmiReminders();
    if (row) showToast(t('common.deleted'), async () => { await restoreEmiPayment(row); await load(); void rescheduleEmiReminders(); });
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg + 2 }} keyboardShouldPersistTaps="handled">
        {item ? (
          <Card tint={c.surfaceAlt}>
            <Txt bold>{d?.loan.name} · {t('emi.emiNo', { seq })} · {formatDate(item.due_date)}</Txt>
            <Txt variant="muted">{formatINR(item.amount)}{item.paid > 0 ? ` · ${t('emi.paidAmount', { amount: formatINR(item.paid) })}` : ''} · {t('emi.balance', { amount: formatINR(item.balance) })}</Txt>
          </Card>
        ) : null}
        <AmountDisplay expr={expr} active={keypad} tone="out" onPress={() => { Keyboard.dismiss(); setKeypad(true); }} />
        {overflow > 0 ? <Txt color={c.orange}>{t('emi.payHint')} (+{formatINR(overflow)})</Txt> : null}
        <DateField label={t('common.date')} value={date} onChange={setDate} />
        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('common.mode')}</Txt>
          <Chips value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
        </View>
        <Field label={t('common.note')} value={note} onChangeText={setNote} onFocus={() => setKeypad(false)} />

        {item && item.payments.length > 0 ? (
          <View style={{ gap: spacing.sm }}>
            <Txt variant="muted" style={{ fontWeight: '500' }}>{t('emi.payments')}</Txt>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              {item.payments.map((p) => (
                <EntryRow key={p.id} title={formatDate(p.date)} subtitle={[t(`modes.${p.mode}`), p.note].filter(Boolean).join(' · ')} amount={p.amount} direction="out"
                  onLongPress={() => void removePayment(p)} />
              ))}
            </Card>
            <Txt variant="small">{t('list.longPressHint')}</Txt>
          </View>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind="red" label={t('common.save')} onPress={() => void save()} />
        {keypad ? <AmountKeypad expr={expr} onChange={setExpr} /> : null}
      </View>
    </SafeAreaView>
  );
}
