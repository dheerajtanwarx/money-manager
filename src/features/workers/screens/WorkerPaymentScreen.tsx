import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AmountDisplay, AmountKeypad, BigButton, Chips, DateField, Field, Txt, confirmDelete, useToast } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addMonthsKey, monthKey, todayISO, type MonthKey } from '@mm/core/lib/date';
import { evaluate } from '@mm/core/lib/calc';
import { formatINR, toPaise, toRupees } from '@mm/core/lib/money';
import type { PayMode, Worker } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deletePayment, getPayment, getWorker, restorePayment, savePayment, workerData } from '@mm/core/features/workers/repo';
import { workerLedger, type PaymentKind } from '@mm/core/features/workers/logic';
import { monthLabel, paymentKindLabel } from '@mm/core/features/workers/format';

const KINDS: readonly PaymentKind[] = ['advance', 'partial', 'full', 'bonus'];
const MODES: readonly PayMode[] = ['cash', 'upi', 'bank', 'card'];

export function WorkerPaymentScreen({ route, navigation }: RootScreenProps<'WorkerPayment'>) {
  const { workerId, id } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const thisMonth = monthKey(todayISO());
  const [worker, setWorker] = useState<Worker | null>(null);
  const [dueByMonth, setDueByMonth] = useState<Record<string, number>>({});
  const [kind, setKind] = useState<PaymentKind>('partial');
  const [expr, setExpr] = useState('');
  const [keypad, setKeypad] = useState(true);
  const [month, setMonth] = useState<MonthKey>(route.params.month ?? thisMonth);
  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState<PayMode>('cash');
  const [note, setNote] = useState('');

  useEffect(() => {
    void (async () => {
      const w = await getWorker(workerId);
      setWorker(w);
      if (w) {
        const d = await workerData(workerId);
        const others = id ? d.payments.filter((p) => p.id !== id) : d.payments;
        const rows = workerLedger(w, d.leaves, others, todayISO());
        setDueByMonth(Object.fromEntries(rows.map((r) => [r.month, r.closing])));
      }
      if (id) {
        const p = await getPayment(id);
        if (!p) return;
        setKind(p.kind); setExpr(String(toRupees(p.amount))); setMonth(p.period_month ?? monthKey(p.date)); setDate(p.date); setMode(p.mode); setNote(p.note ?? '');
        setKeypad(false);
      }
    })();
  }, [workerId, id]);

  useLayoutEffect(() => { navigation.setOptions({ title: t('staff.payTitle', { name: worker?.name ?? '' }) }); }, [navigation, worker]);

  const due = dueByMonth[month] ?? 0;
  const onKind = (k: PaymentKind) => {
    setKind(k);
    if (k === 'full' && due > 0 && !expr) setExpr(String(toRupees(due)));
  };

  const save = async () => {
    const v = evaluate(expr);
    if (v === null || v <= 0) { Alert.alert(t('form.amountRequired')); setKeypad(true); return; }
    await savePayment({ worker_id: workerId, amount: toPaise(v), date, kind, mode, period_month: month, note: note.trim() || null }, id);
    showToast(t('common.saved'));
    navigation.goBack();
  };

  const remove = async () => {
    if (!id || !(await confirmDelete())) return;
    const row = await deletePayment(id);
    if (row) showToast(t('common.deleted'), () => restorePayment(row));
    navigation.goBack();
  };

  const monthOptions = [...new Set([addMonthsKey(thisMonth, -1), thisMonth, month])].sort().map((m) => ({ value: m, label: monthLabel(m) }));

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg + 2 }} keyboardShouldPersistTaps="handled">
        <AmountDisplay expr={expr} active={keypad} tone="out" onPress={() => { Keyboard.dismiss(); setKeypad(true); }} />
        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('staff.kind')}</Txt>
          <Chips wrap value={kind} onChange={onKind} options={KINDS.map((k) => ({ value: k, label: paymentKindLabel(k) }))} />
        </View>
        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('staff.forMonth')}</Txt>
          <Chips value={month} onChange={setMonth} options={monthOptions} />
          <Txt variant="muted" color={due > 0 ? c.orange : c.textMuted}>
            {due > 0 ? `${t('staff.balanceDue')}: ${formatINR(due)}` : due < 0 ? `${t('staff.advanceHeld')}: ${formatINR(-due)}` : t('staff.allClear')}
          </Txt>
        </View>
        <DateField label={t('common.date')} value={date} onChange={setDate} />
        <View style={{ gap: spacing.sm }}>
          <Txt variant="muted" style={{ fontWeight: '500' }}>{t('common.mode')}</Txt>
          <Chips value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: t(`modes.${m}`) }))} />
        </View>
        <Field label={t('common.note')} value={note} onChangeText={setNote} onFocus={() => setKeypad(false)} />
        {id ? <BigButton kind="danger" label={t('common.delete')} onPress={() => void remove()} /> : null}
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, gap: spacing.sm, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind="red" label={t('common.save')} onPress={() => void save()} />
        {keypad ? <AmountKeypad expr={expr} onChange={setExpr} /> : null}
      </View>
    </SafeAreaView>
  );
}
