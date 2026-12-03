import React from 'react';
import { TextInput } from 'react-native';
import { font, radius, spacing, touch, useTheme } from '../theme';
import { t } from '../i18n';

export function SearchBar({ value, onChangeText, placeholder }: { value: string; onChangeText: (s: string) => void; placeholder?: string }) {
  const { c } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder ?? t('common.search')}
      placeholderTextColor={c.textMuted}
      accessibilityLabel={placeholder ?? t('common.search')}
      style={{ minHeight: touch, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, paddingHorizontal: spacing.lg, fontSize: font.md, color: c.text }}
    />
  );
}
