import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Txt } from './Txt';
import { radius, spacing, useTheme } from '../theme';

export interface ChipOption<T extends string> { value: T; label: string }

/** Single-select chip row, used for filters and toggles (e.g. Home / Business). */
export function Chips<T extends string>({ options, value, onChange, wrap = false }: { options: readonly ChipOption<T>[]; value: T; onChange: (v: T) => void; wrap?: boolean }) {
  const { c } = useTheme();
  const chips = options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: active }}
            style={{ minHeight: 44, paddingHorizontal: spacing.lg, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: active ? c.primary : c.surface, borderWidth: 1, borderColor: active ? c.primary : c.border }}>
            <Txt bold color={active ? c.onPrimary : c.text}>{o.label}</Txt>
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
