import React from 'react';
import { View } from 'react-native';
import { Txt } from './Txt';
import { useTheme } from '../theme';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]!.charAt(0);
  const second = parts.length > 1 ? parts[parts.length - 1]!.charAt(0) : '';
  return (first + second).toUpperCase();
}

/** Round initials badge: pale blue with blue letters (Khatabook style). */
export function Avatar({ name, size = 42, bg, fg }: { name: string; size?: number; bg?: string; fg?: string }) {
  const { c, isDark } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? (isDark ? '#22365C' : '#E6EDFB'), alignItems: 'center', justifyContent: 'center' }}>
      <Txt color={fg ?? c.primary} style={{ fontSize: size * 0.38, fontWeight: '600' }}>{initials(name)}</Txt>
    </View>
  );
}
