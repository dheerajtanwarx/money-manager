import React from 'react';
import { Pressable, View, type ViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { radius, shadow, spacing, useTheme } from '../theme';

export interface CardProps extends ViewProps {
  onPress?: () => void;
  tint?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** White card with a soft shadow (no border), like Khatabook's summary cards. */
export function Card({ onPress, tint, style, children, accessibilityLabel, ...rest }: CardProps) {
  const { c, isDark } = useTheme();
  const s: StyleProp<ViewStyle> = [
    { backgroundColor: tint ?? c.surface, borderRadius: radius.md, padding: spacing.lg },
    isDark ? { borderWidth: 1, borderColor: c.border } : shadow,
    style,
  ];
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [s, pressed && { opacity: 0.8 }]} {...rest}>
        {children}
      </Pressable>
    );
  }
  return <View style={s} {...rest}>{children}</View>;
}
