import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { BigButton, Card, Chips, DateField, Field, Screen, SwitchRow, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addMonthsKey, formatDate, monthKey, todayISO, clampedDate, type ISODate } from '@mm/core/lib/date';
import { formatINR, toPaise, toRupees } from '@mm/core/lib/money';
import type { Scope } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteLoan, getLoan, saveLoan, ScheduleConflictError } from '@mm/core/features/emi/repo';
import { buildSchedule, calcEmi } from '@mm/core/features/emi/logic';
import { rescheduleEmiReminders } from '../reminders';
import { useScopeLabel } from '../../settings/useScopeLabel';
import { useSettings } from '../../settings/store';

export function LoanFormScreen({ route, navigation }: RootScreenProps<'LoanForm'>) {
  const id = route.params.loanId;
  const { c } = useTheme();
  const scopeLabel = useScopeLabel();
  const settings = useSettings((s) => s.values);
  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [principal, setPrincipal] = useState('');
  const [emi, setEmi] = useState('');
  const [rate, setRate] = useState('');
  const [tenure, setTenure] = useState('');
  const [firstDue, setFirstDue] = useState<ISODate>(clampedDate(addMonthsKey(monthKey(todayISO()), 1), 5));
  const [dueDay, setDueDay] = useState(5);
  const [scope, setScope] = useState<Scope>('home');
  const [remind, setRemind] = useState(true);
  const [note, setNote] = useState('');

  useLayoutEffect(() => { navigation.setOptions({ title: t(id ? 'emi.edit' : 'emi.add') }); }, [navigation, id]);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      const l = await getLoan(id);
      if (!l) return;
      setName(l.name); setLender(l.lender ?? ''); setPrincipal(l.principal ? String(toRupees(l.principal)) : ''); setEmi(String(toRupees(l.emi_amount)));
      setRate(l.interest_rate ? String(l.interest_rate) : ''); setTenure(String(l.tenure)); setFirstDue(l.start_date); setDueDay(l.due_day);
      setScope(l.scope); setRemind(!!l.remind); setNote(l.note ?? '');
    })();
  }, [id]);

  const n = Math.floor(Number(tenure) || 0);
  const emiPaise = toPaise(emi);
  const schedule = n > 0 && emiPaise > 0 ? buildSchedule({ emi_amount: emiPaise, start_date: firstDue, due_day: dueDay, tenure: n }) : [];
  const total = emiPaise * n;
  const interest = toPaise(principal) > 0 && total > 0 ? total - toPaise(principal) : 0;
  const rateNum = Number(rate.replace(',', '.'));

  const onFirstDue = (d: ISODate) => { setFirstDue(d); setDueDay(Number(d.slice(8, 10))); };

  const save = async () => {
    if (!name.trim() || emiPaise <= 0 || n <= 0) { Alert.alert(t('emi.required')); return; }
    try {
      const lid = await saveLoan({
        name, lender: lender.trim() || null, principal: toPaise(principal), emi_amount: emiPaise, start_date: firstDue, due_day: dueDay,
        tenure: n, interest_rate: Number.isFinite(rateNum) && rateNum > 0 ? rateNum : null, scope, remind, note: note.trim() || null,
      }, id);
      void rescheduleEmiReminders();
      if (id) navigation.goBack();
      else navigation.replace('LoanDetail', { loanId: lid, name: name.trim() });
    } catch (e) {
      if (e instanceof ScheduleConflictError) Alert.alert(t('emi.conflict'));
      else throw e;
    }
  };

  const remove = () => {
    if (!id) return;
    Alert.alert(t('emi.delete'), t('emi.deleteBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: async () => { await deleteLoan(id); void rescheduleEmiReminders(); navigation.navigate('Loans'); } },
    ]);
  };

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} />}>
      <Field label={t('emi.name')} value={name} onChangeText={setName} autoFocus={!id} />
      <Field label={t('emi.lender')} value={lender} onChangeText={setLender} />
      <Field label={t('emi.principal')} value={principal} onChangeText={setPrincipal} keyboardType="decimal-pad" />
      <Field label={t('emi.rate')} value={rate} onChangeText={setRate} keyboardType="decimal-pad" />
      <Field label={t('emi.tenure')} value={tenure} onChangeText={setTenure} keyboardType="number-pad" />
      <Field label={t('emi.emiAmount')} value={emi} onChangeText={setEmi} keyboardType="decimal-pad" style={{ fontSize: 22, fontWeight: '700' }} />
      {toPaise(principal) > 0 && rateNum > 0 && n > 0 ? (
        <BigButton kind="outline" label={`${t('emi.calcEmi')}: ${formatINR(calcEmi(toPaise(principal), rateNum, n))}`}
          onPress={() => setEmi(String(toRupees(calcEmi(toPaise(principal), rateNum, n))))} />
      ) : null}
      <DateField label={t('emi.firstDue')} value={firstDue} onChange={onFirstDue} shortcuts={false} />
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('emi.dueDay')}: {dueDay}</Txt>
        <Chips value={String(dueDay)} onChange={(v) => setDueDay(Number(v))}
          options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
      </View>
      {schedule.length > 0 ? (
        <Card tint={c.surfaceAlt}>
          <Txt bold>{t('emi.preview', { date: formatDate(schedule[schedule.length - 1]!.due_date), total: formatINR(total) })}</Txt>
          {interest > 0 ? <Txt variant="muted">{t('emi.previewInterest', { amount: formatINR(interest) })}</Txt> : null}
        </Card>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('emi.scope')}</Txt>
        <Chips value={scope} onChange={setScope} options={[{ value: 'home', label: scopeLabel('home') }, { value: 'business', label: scopeLabel('business') }]} />
      </View>
      <SwitchRow label={t('emi.remind')} hint={t('emi.remindHint', { days: settings.emiRemindDaysBefore ?? '3', hour: settings.reminderHour ?? '9' })} value={remind} onChange={setRemind} />
      <Field label={t('emi.note')} value={note} onChangeText={setNote} multiline />
      {id ? <BigButton kind="danger" label={t('emi.delete')} onPress={remove} /> : null}
    </Screen>
  );
}
