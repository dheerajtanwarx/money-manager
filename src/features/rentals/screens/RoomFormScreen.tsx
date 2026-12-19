import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { BigButton, Chips, Field, Screen, Txt } from '../../../components';
import { spacing } from '../../../theme';
import { t } from '@mm/core/i18n';
import { toPaise, toRupees } from '@mm/core/lib/money';
import type { Scope } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteRoom, getRoom, saveRoom } from '@mm/core/features/rentals/repo';
import { useScopeLabel } from '../../settings/useScopeLabel';

export function RoomFormScreen({ route, navigation }: RootScreenProps<'RoomForm'>) {
  const id = route.params.roomId;
  const scopeLabel = useScopeLabel();
  const [name, setName] = useState('');
  const [rent, setRent] = useState('');
  const [scope, setScope] = useState<Scope>('home');

  useLayoutEffect(() => { navigation.setOptions({ title: t(id ? 'rent.editRoom' : 'rent.addRoom') }); }, [navigation, id]);
  useEffect(() => {
    if (!id) return;
    void getRoom(id).then((r) => { if (r) { setName(r.name); setRent(String(toRupees(r.rent))); setScope(r.scope); } });
  }, [id]);

  const save = async () => {
    if (!name.trim()) return;
    await saveRoom({ name, rent: toPaise(rent), scope }, id);
    navigation.goBack();
  };

  const remove = async () => {
    if (!id) return;
    if (!(await deleteRoom(id))) { Alert.alert(t('rent.roomInUse')); return; }
    navigation.goBack();
  };

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} disabled={!name.trim()} />}>
      <Field label={t('rent.roomName')} value={name} onChangeText={setName} autoFocus={!id} placeholder={t('pdf.roomPlaceholder')} />
      <Field label={t('rent.roomRent')} value={rent} onChangeText={setRent} keyboardType="decimal-pad" style={{ fontSize: 22, fontWeight: '700' }} />
      <View style={{ gap: spacing.sm }}>
        <Txt variant="muted" style={{ fontWeight: '500' }}>{t('rent.scope')}</Txt>
        <Chips value={scope} onChange={setScope} options={[{ value: 'home', label: scopeLabel('home') }, { value: 'business', label: scopeLabel('business') }]} />
      </View>
      {id ? <BigButton kind="danger" label={t('rent.deleteRoom')} onPress={() => void remove()} /> : null}
    </Screen>
  );
}
