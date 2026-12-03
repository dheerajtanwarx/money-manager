import React from 'react';
import { useNavigation } from '@react-navigation/native';
import { Card, Screen, Txt } from '../../../components';
import { spacing } from '../../../theme';
import { t } from '../../../i18n';
import { View } from 'react-native';
import { MODULES, openModule } from '../../../app/modules';

const IN_TABS = new Set(['expenses', 'income', 'reports']);

export function MoreScreen() {
  const nav = useNavigation();
  return (
    <Screen>
      {MODULES.filter((m) => !IN_TABS.has(m.key)).map((m) => (
        <Card key={m.key} onPress={() => openModule(nav, m.key)} accessibilityLabel={t(m.title)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
            <Txt style={{ fontSize: 28 }}>{m.icon}</Txt>
            <Txt variant="title">{t(m.title)}</Txt>
          </View>
        </Card>
      ))}
      <Card onPress={() => nav.navigate('Categories')} accessibilityLabel={t('modules.categories')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <Txt style={{ fontSize: 28 }}>🏷️</Txt>
          <Txt variant="title">{t('modules.categories')}</Txt>
        </View>
      </Card>
    </Screen>
  );
}
