import React from 'react';
import { View } from 'react-native';
import { Txt } from './Txt';
import { radius, spacing, statusColors, useTheme, type StatusKind } from '../theme';
import { t } from '@mm/core/i18n';

export function StatusBadge({ status, label }: { status: StatusKind; label?: string }) {
  const { c } = useTheme();
  const { fg, bg } = statusColors(c, status);
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Txt style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }} color={fg}>{(label ?? t(`status.${status}`)).toUpperCase()}</Txt>
    </View>
  );
}
