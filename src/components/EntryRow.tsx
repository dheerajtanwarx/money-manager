import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { Money } from './Money';
import { spacing, touch, useTheme } from '../theme';
import type { Paise } from '../lib/money';

/** One ledger line: title + subtitle on the left, coloured amount on the right (green in / red out). */
export function EntryRow({ title, subtitle, amount, direction, onPress, onLongPress, right }: {
  title: string; subtitle?: string; amount: Paise; direction: 'in' | 'out';
  onPress?: () => void; onLongPress?: () => void; right?: React.ReactNode;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: touch + 16, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, backgroundColor: pressed ? c.surfaceAlt : c.surface, borderBottomWidth: 1, borderColor: c.border, gap: spacing.md })}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt bold numberOfLines={1}>{title}</Txt>
        {subtitle ? <Txt variant="muted" numberOfLines={1}>{subtitle}</Txt> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Money paise={amount} tone={direction} />
        {right}
      </View>
    </Pressable>
  );
}
