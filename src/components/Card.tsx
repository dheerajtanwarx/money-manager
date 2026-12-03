import React from 'react';
import { Pressable, View, type ViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { radius, spacing, useTheme } from '../theme';

export interface CardProps extends ViewProps {
  onPress?: () => void;
  tint?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function Card({ onPress, tint, style, children, accessibilityLabel, ...rest }: CardProps) {
  const { c } = useTheme();
  const s: StyleProp<ViewStyle> = [
    { backgroundColor: tint ?? c.surface, borderRadius: radius.md, padding: spacing.lg, borderWidth: 1, borderColor: c.border },
    style,
  ];
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [s, pressed && { opacity: 0.75 }]} {...rest}>
        {children}
      </Pressable>
    );
  }
  return <View style={s} {...rest}>{children}</View>;
}
