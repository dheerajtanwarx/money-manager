import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { BrandHeader, Card, Group, Icon, ListItem, ModuleGrid, SectionTitle, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '../../../i18n';
import { MODULES, openModule, type TileKey } from '../../../app/modules';
import { useSettings } from '../../settings/store';
import { initials } from '../../../components/Avatar';

export function MoreScreen() {
  const { c } = useTheme();
  const nav = useNavigation();
  const values = useSettings((s) => s.values);
  const business = values.businessName || t('app.name');
  const tiles = MODULES.filter((m) => m.key !== 'settings');

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BrandHeader />
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
        {/* Business profile */}
        <Card onPress={() => nav.navigate('BusinessProfile')} accessibilityLabel={t('profile.edit')} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center' }}>
            <Txt color={c.onBrand} style={{ fontSize: 20, fontWeight: '700' }}>{initials(business)}</Txt>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt style={{ fontSize: 17, fontWeight: '600' }} numberOfLines={2}>{business}</Txt>
            <Txt variant="muted">{values.ownerName || t('profile.title')}</Txt>
          </View>
          <Pressable onPress={() => nav.navigate('BusinessProfile')} hitSlop={8} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Txt color={c.primary} style={{ fontWeight: '700', fontSize: 13 }}>{t('profile.edit').toUpperCase()}</Txt>
            <Icon name="chevron-right" size={18} color={c.primary} />
          </Pressable>
        </Card>

        <Card style={{ paddingVertical: spacing.lg, paddingHorizontal: spacing.xs }}>
          <ModuleGrid tiles={tiles.map((m) => ({ key: m.key, label: t(m.title), icon: m.icon, color: m.color, tint: m.tint }))}
            onPress={(k) => openModule(nav, k as TileKey)} />
        </Card>

        <SectionTitle>{t('settings.title')}</SectionTitle>
        <Group>
          <ListItem icon="cog-outline" title={t('settings.title')} subtitle={`${t('settings.language')} · ${t('settings.security')} · ${t('settings.reminders')}`} onPress={() => nav.navigate('Settings')} />
          <ListItem icon="cloud-upload-outline" title={t('settings.backup')} subtitle={t('settings.backupHint')} onPress={() => nav.navigate('Settings')} />
        </Group>
      </ScrollView>
    </View>
  );
}
