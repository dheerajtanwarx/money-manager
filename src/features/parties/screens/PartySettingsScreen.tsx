import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { BigButton, Card, Chips, DateField, Field, Screen, SwitchRow, Txt } from '../../../components';
import { spacing } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO, type ISODate } from '@mm/core/lib/date';
import type { PartyKind } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteParty, getParty, updateParty } from '@mm/core/features/parties/repo';

export function PartySettingsScreen({ route, navigation }: RootScreenProps<'PartySettings'>) {
  const { partyId } = route.params;
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [kind, setKind] = useState<PartyKind>('customer');
  const [rate, setRate] = useState('');
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [fromFirst, setFromFirst] = useState(true);
  const [from, setFrom] = useState<ISODate>(todayISO());

  useEffect(() => {
    void (async () => {
      const p = await getParty(partyId);
      if (!p) return;
      setName(p.name); setPhone(p.phone ?? ''); setKind(p.kind);
      setRate(p.interest_rate ? String(p.interest_rate) : ''); setPeriod(p.interest_period);
      setFromFirst(!p.interest_from); if (p.interest_from) setFrom(p.interest_from);
    })();
  }, [partyId]);

  const save = async () => {
    if (!name.trim()) return;
    const r = Number(rate.replace(',', '.'));
    await updateParty(partyId, {
      name: name.trim(), phone: phone.trim() || null, kind,
      interest_rate: Number.isFinite(r) && r > 0 ? r : 0, interest_period: period, interest_from: fromFirst ? null : from,
    });
    navigation.goBack();
  };

  const remove = () => {
    Alert.alert(t('parties.deleteParty', { name }), t('parties.deletePartyBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: async () => { await deleteParty(partyId); navigation.popToTop(); } },
    ]);
  };

  return (
    <Screen footer={<BigButton label={t('parties.saveParty')} onPress={() => void save()} style={{ flex: 1 }} disabled={!name.trim()} />}>
      <Field label={t('parties.name')} value={name} onChangeText={setName} autoCapitalize="words" />
      <Field label={t('parties.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('parties.type')}</Txt>
        <Chips value={kind} onChange={setKind} options={[
          { value: 'customer', label: t('parties.customer') }, { value: 'supplier', label: t('parties.supplier') }, { value: 'family', label: t('parties.family') },
        ]} />
      </View>

      <Card style={{ gap: spacing.md }}>
        <Txt variant="title">{t('parties.interest')}</Txt>
        <Txt variant="muted">{t('parties.interestHint')}</Txt>
        <Field label={t('parties.interestRate')} value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder="0" />
        <Chips value={period} onChange={setPeriod} options={[{ value: 'month', label: t('parties.perMonth') }, { value: 'year', label: t('parties.perYear') }]} />
        <SwitchRow label={t('parties.interestFromFirst')} value={fromFirst} onChange={setFromFirst} />
        {!fromFirst ? <DateField label={t('parties.interestFrom')} value={from} onChange={setFrom} shortcuts={false} /> : null}
        <Txt variant="small">{t('parties.openingNote')}</Txt>
      </Card>

      <BigButton kind="danger" label={t('parties.deleteParty', { name: name || '' })} onPress={remove} />
    </Screen>
  );
}
