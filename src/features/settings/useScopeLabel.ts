import { useSettings } from './store';
import { t } from '@mm/core/i18n';
import type { Scope } from '@mm/core/db/types';

/** "Home" or the business name (e.g. "Rajasthan Kulfi Bhandar"). */
export function useScopeLabel(): (s: Scope) => string {
  const businessName = useSettings((s) => s.values.businessName);
  return (s) => (s === 'home' ? t('common.home') : businessName?.trim() || t('common.business'));
}
