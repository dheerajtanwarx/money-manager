import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Txt } from './Txt';
import { radius, spacing, useTheme } from '../theme';

export interface ChipOption<T extends string> { value: T; label: string }

/** Single-select pill chips: selected = light blue with blue text and border. */
export function Chips<T extends string>({ options, value, onChange, wrap = false }: { options: readonly ChipOption<T>[]; value: T; onChange: (v: T) => void; wrap?: boolean }) {
  const { c, isDark } = useTheme();
  const activeBg = isDark ? '#1E3359' : '#E8EFFC';
  const chips = options.map((o) => {
    const active = o.value === value;
    return (
      <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: active }} hitSlop={4}
        style={{ minHeight: 36, paddingHorizontal: spacing.md + 2, justifyContent: 'center', borderRadius: radius.pill,
          backgroundColor: active ? activeBg : c.surface, borderWidth: 1, borderColor: active ? c.primary : c.border }}>
        <Txt color={active ? c.primary : c.text} style={{ fontSize: 14, fontWeight: active ? '600' : '400' }}>{o.label}</Txt>
      </Pressable>
    );
  });
  if (wrap) return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {chips}
    </ScrollView>
  );
}
