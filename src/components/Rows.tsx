import React from 'react';
import { Pressable, View } from 'react-native';
import { Txt } from './Txt';
import { Icon, type IconName } from './Icon';
import { radius, shadow, spacing, touch, useTheme } from '../theme';

/** Grey caption above a group (e.g. "REMINDERS"). */
export function SectionTitle({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs, marginTop: spacing.sm }}>
      <Txt variant="label">{children}</Txt>
      {right}
    </View>
  );
}

/** White group of rows with dividers (settings / lists inside a page). */
export function Group({ children }: { children: React.ReactNode }) {
  const { c, isDark } = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ backgroundColor: c.surface, borderRadius: radius.md, overflow: 'hidden' }, isDark ? { borderWidth: 1, borderColor: c.border } : shadow]}>
      {items.map((child, i) => (
        <View key={i} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.border }}>{child}</View>
      ))}
    </View>
  );
}

/** Tappable row: coloured icon, title, optional subtitle, optional right content, chevron. */
export function ListItem({ icon, iconColor, title, subtitle, right, onPress, disabled, chevron = true }: {
  icon?: IconName; iconColor?: string; title: string; subtitle?: string; right?: React.ReactNode;
  onPress?: () => void; disabled?: boolean; chevron?: boolean;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled || !onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch + 8, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm,
        backgroundColor: pressed ? c.surfaceAlt : 'transparent', opacity: disabled ? 0.5 : 1 })}>
      {icon ? <Icon name={icon} size={22} color={iconColor ?? c.primary} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt style={{ fontWeight: '500' }} numberOfLines={1}>{title}</Txt>
        {subtitle ? <Txt variant="muted" numberOfLines={2}>{subtitle}</Txt> : null}
      </View>
      {right}
      {onPress && chevron ? <Icon name="chevron-right" size={22} color={c.textMuted} /> : null}
    </Pressable>
  );
}

/** Fixed bottom bar for 1–2 main actions (YOU GAVE / YOU GOT, SAVE). */
export function BottomBar({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, backgroundColor: c.surface,
      borderTopWidth: 1, borderColor: c.border }}>
      {children}
    </View>
  );
}
