import type { NavigationProp } from '@react-navigation/native';
import type { StringKey } from '@mm/core/i18n';
import type { IconName } from '../components/Icon';
import type { RootStackParamList } from './types';

export type TileKey = 'settings' | 'reports' | 'workers' | 'notes' | 'emi' | 'rentals' | 'expenses' | 'income' | 'cashbook' | 'family' | 'parties' | 'categories';

export interface ModuleTile { key: TileKey; title: StringKey; icon: IconName; color: string; tint: string }

/** Module tiles for Home and More. */
export const MODULES: readonly ModuleTile[] = [
  { key: 'expenses', title: 'more.expenses', icon: 'receipt-text-minus', color: '#B4232C', tint: '#FCE8E9' },
  { key: 'income', title: 'more.income', icon: 'cash-plus', color: '#1B8A47', tint: '#E3F4EA' },
  { key: 'cashbook', title: 'more.cashbook', icon: 'book-open-variant', color: '#1A56B0', tint: '#E6EEFB' },
  { key: 'family', title: 'more.family', icon: 'account-group', color: '#7B3FB5', tint: '#F1E8FA' },
  { key: 'workers', title: 'more.staff', icon: 'account-hard-hat', color: '#8A6D12', tint: '#FBF3DA' },
  { key: 'notes', title: 'more.notes', icon: 'note-text-outline', color: '#0E7C86', tint: '#E0F4F5' },
  { key: 'emi', title: 'more.loans', icon: 'bank', color: '#1B8A47', tint: '#E3F4EA' },
  { key: 'rentals', title: 'more.rentals', icon: 'home-city', color: '#C26A0A', tint: '#FDF0DF' },
  { key: 'reports', title: 'more.reports', icon: 'chart-bar', color: '#1A56B0', tint: '#E6EEFB' },
  { key: 'categories', title: 'more.categories', icon: 'tag-multiple', color: '#B0337A', tint: '#FBE7F2' },
  { key: 'settings', title: 'more.settings', icon: 'cog', color: '#5E6B7A', tint: '#ECEFF2' },
];

export function openModule(nav: Pick<NavigationProp<RootStackParamList>, 'navigate'>, key: TileKey): void {
  switch (key) {
    case 'expenses': nav.navigate('Expenses'); break;
    case 'income': nav.navigate('Income'); break;
    case 'cashbook': nav.navigate('Tabs', { screen: 'CashbookTab' }); break;
    case 'parties': nav.navigate('Tabs', { screen: 'PartiesTab' }); break;
    case 'family': nav.navigate('Family'); break;
    case 'categories': nav.navigate('Categories'); break;
    case 'workers': nav.navigate('Workers'); break;
    case 'notes': nav.navigate('Notes'); break;
    case 'emi': nav.navigate('Loans'); break;
    case 'rentals': nav.navigate('Rentals'); break;
    case 'reports': nav.navigate('Reports'); break;
    case 'settings': nav.navigate('Settings'); break;
  }
}
