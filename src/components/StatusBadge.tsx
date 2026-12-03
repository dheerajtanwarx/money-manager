import React from 'react';
import { View } from 'react-native';
import { Txt } from './Txt';
import { radius, spacing, statusColors, useTheme, type StatusKind } from '../theme';
import { t } from '../i18n';

export function StatusBadge({ status, label }: { status: StatusKind; label?: string }) {
  const { c } = useTheme();
  const { fg, bg } = statusColors(c, status);
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, alignSelf: 'flex-start' }}>
      <Txt variant="small" bold color={fg}>{label ?? t(`status.${status}`)}</Txt>
    </View>
  );
}
