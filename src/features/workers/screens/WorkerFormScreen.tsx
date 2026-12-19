import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { BigButton, Chips, DateField, Field, Screen, SwitchRow, Txt } from '../../../components';
import { spacing } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO, type ISODate } from '@mm/core/lib/date';
import { toPaise, toRupees } from '@mm/core/lib/money';
import type { Scope } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteWorker, getWorker, saveWorker } from '@mm/core/features/workers/repo';
import type { SalaryType } from '@mm/core/features/workers/logic';
import { useScopeLabel } from '../../settings/useScopeLabel';

export function WorkerFormScreen({ route, navigation }: RootScreenProps<'WorkerForm'>) {
  const id = route.params.workerId;
  const scopeLabel = useScopeLabel();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [type, setType] = useState<SalaryType>('monthly');
  const [amount, setAmount] = useState('');
  const [joining, setJoining] = useState<ISODate>(todayISO());
  const [working, setWorking] = useState(true);
  const [leaving, setLeaving] = useState<ISODate>(todayISO());
  const [scope, setScope] = useState<Scope>('business');
  const [notes, setNotes] = useState('');

  useLayoutEffect(() => { navigation.setOptions({ title: t(id ? 'staff.editStaff' : 'staff.addStaff') }); }, [navigation, id]);

  useEffect(() => {
    if (!id) return;
    void (async () => {
      const w = await getWorker(id);
      if (!w) return;
      setName(w.name); setPhone(w.phone ?? ''); setType(w.salary_type); setAmount(String(toRupees(w.salary_amount)));
      setJoining(w.joining_date); setWorking(!!w.active && !w.leaving_date); if (w.leaving_date) setLeaving(w.leaving_date);
      setScope(w.scope); setNotes(w.notes ?? '');
    })();
  }, [id]);

  const save = async () => {
    const paise = toPaise(amount);
    if (!name.trim() || paise <= 0) { Alert.alert(t('form.amountRequired')); return; }
    const wid = await saveWorker({
      name, phone: phone.trim() || null, salary_type: type, salary_amount: paise, joining_date: joining,
      leaving_date: working ? null : leaving, scope, active: working, notes: notes.trim() || null,
    }, id);
    if (id) navigation.goBack();
    else navigation.replace('WorkerDetail', { workerId: wid, name: name.trim() });
  };

  const remove = () => {
    if (!id) return;
    Alert.alert(t('staff.delete'), t('staff.deleteBody', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: async () => { await deleteWorker(id); navigation.navigate('Workers'); } },
    ]);
  };

  const amountLabel = type === 'monthly' ? 'staff.salaryMonthly' : type === 'daily' ? 'staff.salaryDaily' : 'staff.salaryJob';

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} disabled={!name.trim()} />}>
      <Field label={t('staff.name')} value={name} onChangeText={setName} autoCapitalize="words" autoFocus={!id} />
      <Field label={t('staff.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('staff.salaryType')}</Txt>
        <Chips value={type} onChange={setType} options={[
          { value: 'monthly', label: t('staff.monthly') }, { value: 'daily', label: t('staff.daily') }, { value: 'per_job', label: t('staff.per_job') },
        ]} />
      </View>
      <Field label={t(amountLabel)} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" style={{ fontSize: 24, fontWeight: '700' }} />
      <DateField label={t('staff.joining')} value={joining} onChange={setJoining} shortcuts={false} />
      <SwitchRow label={t('staff.stillWorking')} value={working} onChange={setWorking} />
      {!working ? <DateField label={t('staff.leaving')} value={leaving} onChange={setLeaving} shortcuts={false} /> : null}
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('staff.scope')}</Txt>
        <Chips value={scope} onChange={setScope} options={[{ value: 'business', label: scopeLabel('business') }, { value: 'home', label: scopeLabel('home') }]} />
      </View>
      <Field label={t('staff.notes')} value={notes} onChangeText={setNotes} multiline />
      {id ? <BigButton kind="danger" label={t('staff.delete')} onPress={remove} /> : null}
    </Screen>
  );
}
