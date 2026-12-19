import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { BigButton, Card, DateField, Field, Icon, Money, Screen, SwitchRow, Txt, confirmDelete, useToast } from '../../../components';
import { font, radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addDays, formatDate, todayISO, type ISODate } from '@mm/core/lib/date';
import { formatINR, toPaise, toRupees } from '@mm/core/lib/money';
import type { Worker } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteLeave, getLeave, getWorker, restoreLeave, saveLeave } from '@mm/core/features/workers/repo';
import { absentRange, autoAbsentDays, leaveDeductionTotal } from '@mm/core/features/workers/logic';
import { monthLabel } from '@mm/core/features/workers/format';

export function WorkerLeaveScreen({ route, navigation }: RootScreenProps<'WorkerLeave'>) {
  const { workerId, id } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const [worker, setWorker] = useState<Worker | null>(null);
  const [from, setFrom] = useState<ISODate>(todayISO());
  const [to, setTo] = useState<ISODate>(addDays(todayISO(), 1));
  const [days, setDays] = useState(0);
  const [daysEdited, setDaysEdited] = useState(false);
  const [manual, setManual] = useState(false);
  const [manualAmount, setManualAmount] = useState('');
  const [remark, setRemark] = useState('');

  useEffect(() => {
    void (async () => {
      setWorker(await getWorker(workerId));
      if (!id) return;
      const l = await getLeave(id);
      if (!l) return;
      setFrom(l.from_date); setTo(l.to_date); setDays(l.days); setDaysEdited(l.days !== autoAbsentDays(l.from_date, l.to_date));
      setManual(!!l.is_manual); setManualAmount(l.is_manual ? String(toRupees(l.deduction_amount)) : ''); setRemark(l.remark ?? '');
    })();
  }, [workerId, id]);

  useLayoutEffect(() => { navigation.setOptions({ title: t('staff.leaveTitle', { name: worker?.name ?? '' }) }); }, [navigation, worker]);

  // Recalculate absent days from the dates unless the user edited them.
  const autoDays = autoAbsentDays(from, to);
  const effectiveDays = daysEdited ? days : autoDays;
  const range = absentRange({ from_date: from, days: effectiveDays });
  const auto = worker ? leaveDeductionTotal(worker, { from_date: from, days: effectiveDays }) : { total: 0, byMonth: [] };
  const deduction = manual ? toPaise(manualAmount) : auto.total;

  const onTo = (d: ISODate) => { setTo(d); setDaysEdited(false); };
  const onFrom = (d: ISODate) => { setFrom(d); setDaysEdited(false); if (d >= to) setTo(addDays(d, 1)); };
  const step = (n: number) => { setDays(Math.max(0, effectiveDays + n)); setDaysEdited(true); };

  const save = async () => {
    if (to < from) { Alert.alert(t('staff.returnsOn')); return; }
    await saveLeave({ worker_id: workerId, from_date: from, to_date: to, days: effectiveDays, deduction_amount: deduction, is_manual: manual, remark: remark.trim() || null }, id);
    showToast(t('common.saved'));
    navigation.goBack();
  };

  const remove = async () => {
    if (!id || !(await confirmDelete())) return;
    const row = await deleteLeave(id);
    if (row) showToast(t('common.deleted'), () => restoreLeave(row));
    navigation.goBack();
  };

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} />}>
      <DateField label={t('staff.wentOn')} value={from} onChange={onFrom} />
      <DateField label={t('staff.returnsOn')} value={to} onChange={onTo} shortcuts={false} />

      <Card style={{ gap: spacing.md }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('staff.absentDays')}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <StepButton icon="minus" onPress={() => step(-1)} />
          <Txt bold style={{ fontSize: font.huge, minWidth: 60, textAlign: 'center' }}>{effectiveDays}</Txt>
          <StepButton icon="plus" onPress={() => step(1)} />
          {daysEdited ? (
            <Pressable onPress={() => setDaysEdited(false)} hitSlop={10} accessibilityRole="button">
              <Txt bold color={c.primary}>↺ {autoDays}</Txt>
            </Pressable>
          ) : null}
        </View>
        <Txt variant="muted">{range ? t('staff.absentRange', { from: formatDate(range.start), to: formatDate(range.end) }) : t('staff.noAbsent')}</Txt>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Txt variant="title">{t('staff.autoDeduction')}</Txt>
          <Money paise={deduction} color={c.red} size="xl" />
        </View>
        {!manual ? auto.byMonth.map((m) => (
          <Txt key={m.month} variant="muted">{t('staff.perMonthSplit', { month: monthLabel(m.month), days: m.days, amount: formatINR(m.amount) })}</Txt>
        )) : null}
        <SwitchRow label={t('staff.changeDeduction')} value={manual} onChange={(v) => { setManual(v); if (v && !manualAmount) setManualAmount(String(toRupees(auto.total))); }} />
        {manual ? <Field label={t('staff.deductionAmount')} value={manualAmount} onChangeText={setManualAmount} keyboardType="decimal-pad" /> : null}
      </Card>

      <Field label={t('staff.remark')} value={remark} onChangeText={setRemark} />
      {id ? <BigButton kind="danger" label={t('common.delete')} onPress={() => void remove()} /> : null}
    </Screen>
  );
}

function StepButton({ icon, onPress }: { icon: 'plus' | 'minus'; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={icon}
      style={{ width: touch + 8, height: touch + 8, borderRadius: radius.md, borderWidth: 1.5, borderColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={28} color={c.primary} />
    </Pressable>
  );
}
