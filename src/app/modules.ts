import type { NavigationProp } from '@react-navigation/native';
import type { StringKey } from '../i18n';
import type { ModuleKey, RootStackParamList } from './types';

export type TileKey = ModuleKey | 'expenses' | 'income' | 'reports' | 'dailybook' | 'family';

/** Module tiles on the dashboard and "More" tab. `phase` = when the full screen ships. */
export const MODULES: readonly { key: TileKey; title: StringKey; icon: string; phase: number }[] = [
  { key: 'dailybook', title: 'modules.dailybook', icon: '📒', phase: 2 },
  { key: 'expenses', title: 'modules.expenses', icon: '🧾', phase: 2 },
  { key: 'income', title: 'modules.income', icon: '💰', phase: 2 },
  { key: 'family', title: 'modules.family', icon: '👪', phase: 2 },
  { key: 'workers', title: 'modules.workers', icon: '👷', phase: 3 },
  { key: 'debts', title: 'modules.debts', icon: '🤝', phase: 4 },
  { key: 'notes', title: 'modules.notes', icon: '📝', phase: 4 },
  { key: 'emi', title: 'modules.emi', icon: '🏦', phase: 5 },
  { key: 'rentals', title: 'modules.rentals', icon: '🏠', phase: 6 },
  { key: 'reports', title: 'modules.reports', icon: '📊', phase: 7 },
  { key: 'settings', title: 'modules.settings', icon: '⚙️', phase: 8 },
];

export function openModule(nav: Pick<NavigationProp<RootStackParamList>, 'navigate'>, key: TileKey): void {
  switch (key) {
    case 'expenses': nav.navigate('Tabs', { screen: 'ExpensesTab' }); break;
    case 'income': nav.navigate('Tabs', { screen: 'IncomeTab' }); break;
    case 'reports': nav.navigate('Tabs', { screen: 'ReportsTab' }); break;
    case 'dailybook': nav.navigate('DailyBook'); break;
    case 'family': nav.navigate('Family'); break;
    default: nav.navigate('Module', { module: key });
  }
}
