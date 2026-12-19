import React, { useEffect, useLayoutEffect, useState } from 'react';
import { View } from 'react-native';
import { BigButton, Card, DateField, Money, Screen, SwitchRow, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { todayISO, type ISODate } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { getTenant, moveOut, pendingDuesFor } from '@mm/core/features/rentals/repo';
import { moveOutSettlement } from '@mm/core/features/rentals/logic';
import { rescheduleRentReminders } from '../reminders';

export function MoveOutScreen({ route, navigation }: RootScreenProps<'MoveOut'>) {
  const { tenantId } = route.params;
  const { c } = useTheme();
  const [date, setDate] = useState<ISODate>(todayISO());
  const [useDeposit, setUseDeposit] = useState(true);
  const [dues, setDues] = useState(0);
  const [deposit, setDeposit] = useState(0);
  const [name, setName] = useState('');

  useEffect(() => { void getTenant(tenantId).then((tn) => setName(tn?.name ?? '')); }, [tenantId]);
  useEffect(() => { void pendingDuesFor(tenantId, date).then((r) => { setDues(r.dues); setDeposit(r.deposit); }); }, [tenantId, date]);
  useLayoutEffect(() => { navigation.setOptions({ title: t('rent.moveOutTitle', { name }) }); }, [navigation, name]);

  const preview = moveOutSettlement(dues, deposit, useDeposit);

  const confirm = async () => {
    await moveOut(tenantId, date, useDeposit);
    void rescheduleRentReminders();
    navigation.goBack();
  };

  return (
    <Screen footer={<BigButton kind="red" label={t('rent.confirmMoveOut')} onPress={() => void confirm()} style={{ flex: 1 }} />}>
      <DateField label={t('rent.moveOutDate')} value={date} onChange={setDate} />
      <Card style={{ gap: spacing.md }}>
        <Line label={t('rent.pendingDues')}><Money paise={preview.pendingDues} color={preview.pendingDues > 0 ? c.red : c.textMuted} /></Line>
        <Line label={t('rent.depositHeld')}><Money paise={deposit} /></Line>
        <SwitchRow label={t('rent.useDeposit')} value={useDeposit} onChange={setUseDeposit} />
        {preview.adjusted > 0 ? <Line label={t('rent.adjusted')}><Money paise={preview.adjusted} /></Line> : null}
        <View style={{ height: 1, backgroundColor: c.border }} />
        <Line label={t('rent.refund')}><Money paise={preview.refund} color={c.green} size="xl" /></Line>
        {preview.stillOwed > 0 ? <Line label={t('rent.stillOwed')}><Money paise={preview.stillOwed} color={c.red} size="xl" /></Line> : null}
      </Card>
    </Screen>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      {children}
    </View>
  );
}
