import React from 'react';
import { View } from 'react-native';
import { Txt } from './Txt';
import { Icon, type IconName } from './Icon';
import { BigButton } from './BigButton';
import { spacing, useTheme } from '../theme';
import { t } from '@mm/core/i18n';

export function EmptyState({ title, message, actionLabel, onAction, icon = 'notebook-outline' }: { title?: string; message?: string; actionLabel?: string; onAction?: () => void; icon?: IconName }) {
  const { c, isDark } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl, gap: spacing.sm }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: isDark ? c.surfaceAlt : '#E6EDFB', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm }}>
        <Icon name={icon} size={36} color={c.primary} />
      </View>
      {title !== '' ? <Txt variant="title">{title ?? t('common.emptyTitle')}</Txt> : null}
      {message ? <Txt variant="muted" style={{ textAlign: 'center', lineHeight: 19 }}>{message}</Txt> : null}
      {onAction ? <BigButton label={actionLabel ?? t('common.add')} onPress={onAction} style={{ alignSelf: 'stretch', marginTop: spacing.md }} /> : null}
    </View>
  );
}
