import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Icon, type IconName } from './Icon';
import { font, radius, spacing, useTheme } from '../theme';
import { t } from '@mm/core/i18n';

/** Rounded search box with a magnifier, and optional icon buttons on the right (filter, PDF…). */
export function SearchBar({ value, onChangeText, placeholder, actions }: {
  value: string; onChangeText: (s: string) => void; placeholder?: string;
  actions?: readonly { icon: IconName; label: string; onPress: () => void; active?: boolean }[];
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.md, gap: spacing.sm }}>
        <Icon name="magnify" size={22} color={c.textMuted} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder ?? t('common.search')}
          placeholderTextColor={c.textMuted}
          accessibilityLabel={placeholder ?? t('common.search')}
          style={{ flex: 1, fontSize: font.md, color: c.text, paddingVertical: 0 }}
        />
        {value ? (
          <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
            <Icon name="close-circle" size={18} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {actions?.map((a) => (
        <Pressable key={a.label} onPress={a.onPress} accessibilityRole="button" accessibilityLabel={a.label}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: a.active ? c.primary : c.border }}>
          <Icon name={a.icon} size={22} color={c.primary} />
        </Pressable>
      ))}
    </View>
  );
}
