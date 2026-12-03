import React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Txt } from './Txt';
import { Icon, type IconName } from './Icon';
import { radius, spacing, touch, useTheme } from '../theme';

export interface BigButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'green' | 'red' | 'outline' | 'danger' | 'text';
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Solid 48dp button with an uppercase label, like Khatabook's SAVE / YOU GAVE / YOU GOT. */
export function BigButton({ label, onPress, kind = 'primary', icon, disabled, style }: BigButtonProps) {
  const { c } = useTheme();
  const outlined = kind === 'outline' || kind === 'danger';
  const bg = kind === 'green' ? c.green : kind === 'red' ? c.red : outlined || kind === 'text' ? 'transparent' : c.primary;
  const fg = kind === 'danger' ? c.red : outlined || kind === 'text' ? c.primary : '#FFFFFF';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        {
          minHeight: touch, borderRadius: radius.sm, backgroundColor: bg, alignItems: 'center', justifyContent: 'center',
          paddingHorizontal: spacing.lg, borderWidth: outlined ? 1 : 0, borderColor: kind === 'danger' ? c.red : c.primary,
          opacity: disabled ? 0.4 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        {icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Txt color={fg} style={{ fontSize: 15, fontWeight: '700', letterSpacing: 0.5 }} numberOfLines={1}>{label.toUpperCase()}</Txt>
      </View>
    </Pressable>
  );
}
