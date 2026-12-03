import React from 'react';
import { View } from 'react-native';
import { Txt } from './Txt';
import { BigButton } from './BigButton';
import { spacing } from '../theme';
import { t } from '../i18n';

export function EmptyState({ title, message, actionLabel, onAction }: { title?: string; message?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={{ alignItems: 'center', padding: spacing.xxl, gap: spacing.md }}>
      <Txt variant="title">{title ?? t('common.emptyTitle')}</Txt>
      {message ? <Txt variant="muted" style={{ textAlign: 'center' }}>{message}</Txt> : null}
      {onAction ? <BigButton label={actionLabel ?? t('common.add')} onPress={onAction} style={{ alignSelf: 'stretch' }} /> : null}
    </View>
  );
}
