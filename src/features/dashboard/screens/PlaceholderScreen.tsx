import React from 'react';
import { Screen, EmptyState } from '../../../components';
import { t } from '../../../i18n';

/** Temporary screen for modules that arrive in a later phase. */
export function PlaceholderScreen({ phase }: { phase: number }) {
  return (
    <Screen>
      <EmptyState message={t('common.comingSoon', { phase })} />
    </Screen>
  );
}
