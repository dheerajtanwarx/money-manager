import React from 'react';
import { Pressable } from 'react-native';
import { Txt } from './Txt';
import { Icon, type IconName } from './Icon';
import { spacing, useTheme } from '../theme';

/** Floating pill button, bottom-right (e.g. "ADD CUSTOMER"). */
export function Fab({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({
        position: 'absolute', right: spacing.lg, bottom: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
        backgroundColor: c.accent, paddingLeft: spacing.lg, paddingRight: spacing.xl, height: 48, borderRadius: 24, opacity: pressed ? 0.9 : 1,
        elevation: 5, shadowColor: '#000', shadowOpacity: 0.22, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
      })}>
      <Icon name={icon} size={22} color="#FFFFFF" />
      <Txt color="#FFFFFF" style={{ fontSize: 14, fontWeight: '700', letterSpacing: 0.6 }}>{label.toUpperCase()}</Txt>
    </Pressable>
  );
}
