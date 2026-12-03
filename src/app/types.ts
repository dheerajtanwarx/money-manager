import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Scope, TxType } from '../db/types';
import type { ISODate } from '../lib/date';

export type TabParamList = {
  HomeTab: undefined;
  ExpensesTab: undefined;
  IncomeTab: undefined;
  ReportsTab: undefined;
  MoreTab: undefined;
};

/** Modules that still show a "coming in phase N" placeholder. */
export type ModuleKey = 'workers' | 'notes' | 'debts' | 'emi' | 'rentals' | 'settings';

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;
  Module: { module: ModuleKey };
  TxForm: { type: TxType; id?: string; scope?: Scope; categoryName?: string; date?: ISODate; title?: string };
  DailyBook: undefined;
  Family: undefined;
  FamilyPerson: { partyId: string; name: string };
  ReceiveMoney: { partyId: string; name: string };
  Categories: undefined;
};

export type RootScreenProps<K extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, K>;

declare global {
  // Lets useNavigation() be typed app-wide.
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
