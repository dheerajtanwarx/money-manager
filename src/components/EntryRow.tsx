import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { Money } from './Money';
import { Icon, type IconName } from './Icon';
import { spacing, useTheme } from '../theme';
import type { Paise } from '@mm/core/lib/money';

/** One ledger line: optional round icon, title + subtitle, coloured amount on the right (green in / red out). */
export function EntryRow({ title, subtitle, amount, direction, onPress, onLongPress, right, icon }: {
  title: string; subtitle?: string; amount: Paise; direction: 'in' | 'out';
  onPress?: () => void; onLongPress?: () => void; right?: React.ReactNode; icon?: IconName;
}) {
  const { c } = useTheme();
  const tone = direction === 'in' ? c.green : c.red;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingVertical: spacing.sm + 2, paddingHorizontal: spacing.lg, backgroundColor: pressed ? c.surfaceAlt : c.surface, gap: spacing.md })}>
      {icon ? (
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: direction === 'in' ? c.greenBg : c.redBg, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={20} color={tone} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt numberOfLines={1} style={{ fontWeight: '500' }}>{title}</Txt>
        {subtitle ? <Txt variant="muted" numberOfLines={1}>{subtitle}</Txt> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Money paise={amount} tone={direction} size="md" />
        {right}
      </View>
    </Pressable>
  );
}

/** Thin divider inset from the left, used between list rows. */
export function Divider({ inset = 0 }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={{ height: 1, backgroundColor: c.border, marginLeft: inset }} />;
}
