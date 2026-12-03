import React from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';
import { Txt } from './Txt';
import { font, radius, spacing, touch, useTheme } from '../theme';

export interface BigButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'green' | 'red' | 'outline' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Large, high-contrast button (min 56dp tall) for primary actions. */
export function BigButton({ label, onPress, kind = 'primary', disabled, style }: BigButtonProps) {
  const { c } = useTheme();
  const outlined = kind === 'outline' || kind === 'danger';
  const bg = kind === 'green' ? c.green : kind === 'red' ? c.red : outlined ? 'transparent' : c.primary;
  const fg = kind === 'danger' ? c.red : kind === 'outline' ? c.primary : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          minHeight: touch + 8, borderRadius: radius.md, backgroundColor: bg, alignItems: 'center', justifyContent: 'center',
          paddingHorizontal: spacing.lg, borderWidth: outlined ? 2 : 0, borderColor: kind === 'danger' ? c.red : c.primary,
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Txt bold color={fg} style={{ fontSize: font.lg }}>{label}</Txt>
    </Pressable>
  );
}
