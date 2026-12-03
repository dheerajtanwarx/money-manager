import React, { useState } from 'react';
import { BigButton, Field, Screen } from '../../../components';
import { t } from '../../../i18n';
import type { RootScreenProps } from '../../../app/types';
import { useSettings } from '../store';

export function BusinessProfileScreen({ navigation }: RootScreenProps<'BusinessProfile'>) {
  const values = useSettings((s) => s.values);
  const set = useSettings((s) => s.set);
  const [business, setBusiness] = useState(values.businessName ?? '');
  const [owner, setOwner] = useState(values.ownerName ?? '');

  const save = async () => {
    await set('businessName', business.trim());
    await set('ownerName', owner.trim());
    navigation.goBack();
  };

  return (
    <Screen footer={<BigButton label={t('common.save')} onPress={() => void save()} style={{ flex: 1 }} />}>
      <Field label={t('profile.businessName')} value={business} onChangeText={setBusiness} autoCapitalize="words" />
      <Field label={t('profile.ownerName')} value={owner} onChangeText={setOwner} autoCapitalize="words" />
    </Screen>
  );
}
