import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Scope, TxType } from '@mm/core/db/types';
import type { ISODate } from '@mm/core/lib/date';

export type TabParamList = {
  HomeTab: undefined;
  PartiesTab: undefined;
  CashbookTab: undefined;
  MoreTab: undefined;
};


export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;
  Expenses: undefined;
  Income: undefined;
  TxForm: { type: TxType; id?: string; scope?: Scope; categoryName?: string; date?: ISODate; title?: string };
  Family: undefined;
  FamilyPerson: { partyId: string; name: string };
  ReceiveMoney: { partyId: string; name: string };
  Categories: undefined;
  PartyLedger: { partyId: string; name: string };
  PartyEntryForm: { partyId: string; kind: 'gave' | 'got'; id?: string; amount?: number; note?: string };
  PartySettings: { partyId: string };
  BusinessProfile: undefined;
  Workers: undefined;
  WorkerForm: { workerId?: string };
  WorkerDetail: { workerId: string; name: string };
  WorkerPayment: { workerId: string; id?: string; month?: string };
  WorkerLeave: { workerId: string; id?: string };
  Notes: undefined;
  NoteForm: { id?: string; linkedType?: 'worker' | 'party' | 'tenant' | 'loan'; linkedId?: string };
  Loans: undefined;
  LoanForm: { loanId?: string };
  LoanDetail: { loanId: string; name: string };
  EmiPay: { loanId: string; seq: number };
  Rentals: undefined;
  RoomForm: { roomId?: string };
  TenantForm: { tenantId?: string; roomId?: string };
  TenantDetail: { tenantId: string; name: string };
  MoveOut: { tenantId: string };
  Reports: undefined;
  Settings: undefined;
  SetPin: undefined;
  SignIn: { mode?: 'signIn' | 'signUp' } | undefined;
  ForgotPassword: { email?: string } | undefined;
  Account: { link?: boolean } | undefined;
};

export type RootScreenProps<K extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, K>;

declare global {
  // Lets useNavigation() be typed app-wide.
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
