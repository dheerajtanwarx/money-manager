import React from 'react';
import { NavigationContainer, DefaultTheme, DarkTheme, type Theme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList, TabParamList } from './types';
import { useTheme } from '../theme';
import { t } from '@mm/core/i18n';
import { Icon, type IconName } from '../components';
import { DashboardScreen } from '../features/dashboard/screens/DashboardScreen';
import { MoreScreen } from '../features/dashboard/screens/MoreScreen';
import { TxListScreen } from '../features/expenses/screens/TxListScreen';
import { TxFormScreen } from '../features/expenses/screens/TxFormScreen';
import { DailyBookScreen } from '../features/dailybook/screens/DailyBookScreen';
import { FamilyScreen } from '../features/family/screens/FamilyScreen';
import { FamilyPersonScreen } from '../features/family/screens/FamilyPersonScreen';
import { ReceiveMoneyScreen } from '../features/family/screens/ReceiveMoneyScreen';
import { CategoriesScreen } from '../features/categories/screens/CategoriesScreen';
import { PartiesScreen } from '../features/parties/screens/PartiesScreen';
import { PartyLedgerScreen } from '../features/parties/screens/PartyLedgerScreen';
import { PartyEntryFormScreen } from '../features/parties/screens/PartyEntryFormScreen';
import { PartySettingsScreen } from '../features/parties/screens/PartySettingsScreen';
import { BusinessProfileScreen } from '../features/settings/screens/BusinessProfileScreen';
import { WorkersScreen } from '../features/workers/screens/WorkersScreen';
import { NotesScreen } from '../features/notes/screens/NotesScreen';
import { LoansScreen } from '../features/emi/screens/LoansScreen';
import { RentalsScreen } from '../features/rentals/screens/RentalsScreen';
import { RoomFormScreen } from '../features/rentals/screens/RoomFormScreen';
import { TenantFormScreen } from '../features/rentals/screens/TenantFormScreen';
import { TenantDetailScreen } from '../features/rentals/screens/TenantDetailScreen';
import { MoveOutScreen } from '../features/rentals/screens/MoveOutScreen';
import { ReportsScreen } from '../features/reports/screens/ReportsScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { SetPinScreen } from '../features/settings/screens/SetPinScreen';
import { LoanFormScreen } from '../features/emi/screens/LoanFormScreen';
import { LoanDetailScreen } from '../features/emi/screens/LoanDetailScreen';
import { EmiPayScreen } from '../features/emi/screens/EmiPayScreen';
import { NoteFormScreen } from '../features/notes/screens/NoteFormScreen';
import { WorkerFormScreen } from '../features/workers/screens/WorkerFormScreen';
import { WorkerDetailScreen } from '../features/workers/screens/WorkerDetailScreen';
import { WorkerPaymentScreen } from '../features/workers/screens/WorkerPaymentScreen';
import { WorkerLeaveScreen } from '../features/workers/screens/WorkerLeaveScreen';
import { SignInScreen } from '../features/account/screens/SignInScreen';
import { ForgotPasswordScreen } from '../features/account/screens/ForgotPasswordScreen';
import { AccountScreen } from '../features/account/screens/AccountScreen';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

const tabIcon = (name: IconName, focusedName: IconName) => function TabIcon({ focused, color }: { focused: boolean; color: string }) {
  return <Icon name={focused ? focusedName : name} size={24} color={color} />;
};

function Tabs() {
  const { c } = useTheme();
  return (
    <Tab.Navigator screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.textMuted,
      tabBarStyle: { height: 62, paddingBottom: 8, paddingTop: 6, backgroundColor: c.surface, borderTopColor: c.border, elevation: 8 },
      tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
    }}>
      <Tab.Screen name="HomeTab" component={DashboardScreen} options={{ tabBarLabel: t('tabs.home'), tabBarIcon: tabIcon('home-outline', 'home') }} />
      <Tab.Screen name="PartiesTab" component={PartiesScreen} options={{ tabBarLabel: t('tabs.parties'), tabBarIcon: tabIcon('account-multiple-outline', 'account-multiple') }} />
      <Tab.Screen name="CashbookTab" component={DailyBookScreen} options={{ tabBarLabel: t('tabs.cashbook'), tabBarIcon: tabIcon('book-open-outline', 'book-open-variant') }} />
      <Tab.Screen name="MoreTab" component={MoreScreen} options={{ tabBarLabel: t('tabs.more'), tabBarIcon: tabIcon('dots-horizontal-circle-outline', 'dots-horizontal-circle') }} />
    </Tab.Navigator>
  );
}

const ExpensesScreen = () => <TxListScreen type="expense" />;
const IncomeScreen = () => <TxListScreen type="income" />;

export function Navigation() {
  const { c, isDark } = useTheme();
  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme: Theme = { ...base, colors: { ...base.colors, primary: c.primary, background: c.bg, card: c.surface, text: c.text, border: c.border } };
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{
        headerStyle: { backgroundColor: c.brand }, headerTintColor: c.onBrand,
        headerTitleStyle: { fontSize: 18, fontWeight: '600' }, headerShadowVisible: false,
        contentStyle: { backgroundColor: c.bg },
      }}>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen name="Expenses" component={ExpensesScreen} options={{ title: t('tabs.expenses') }} />
        <Stack.Screen name="Income" component={IncomeScreen} options={{ title: t('tabs.income') }} />
        <Stack.Screen name="TxForm" component={TxFormScreen} />
        <Stack.Screen name="PartyLedger" component={PartyLedgerScreen} options={{ title: '' }} />
        <Stack.Screen name="PartyEntryForm" component={PartyEntryFormScreen} />
        <Stack.Screen name="PartySettings" component={PartySettingsScreen} options={{ title: t('parties.settings') }} />
        <Stack.Screen name="Family" component={FamilyScreen} options={{ title: t('family.title') }} />
        <Stack.Screen name="FamilyPerson" component={FamilyPersonScreen} />
        <Stack.Screen name="ReceiveMoney" component={ReceiveMoneyScreen} />
        <Stack.Screen name="Categories" component={CategoriesScreen} options={{ title: t('categories.title') }} />
        <Stack.Screen name="BusinessProfile" component={BusinessProfileScreen} options={{ title: t('profile.title') }} />
        <Stack.Screen name="Workers" component={WorkersScreen} options={{ title: t('staff.title') }} />
        <Stack.Screen name="WorkerForm" component={WorkerFormScreen} />
        <Stack.Screen name="WorkerDetail" component={WorkerDetailScreen} />
        <Stack.Screen name="WorkerPayment" component={WorkerPaymentScreen} />
        <Stack.Screen name="WorkerLeave" component={WorkerLeaveScreen} />
        <Stack.Screen name="Notes" component={NotesScreen} options={{ title: t('notes.title') }} />
        <Stack.Screen name="NoteForm" component={NoteFormScreen} />
        <Stack.Screen name="Loans" component={LoansScreen} options={{ title: t('emi.title') }} />
        <Stack.Screen name="LoanForm" component={LoanFormScreen} />
        <Stack.Screen name="LoanDetail" component={LoanDetailScreen} />
        <Stack.Screen name="EmiPay" component={EmiPayScreen} />
        <Stack.Screen name="Rentals" component={RentalsScreen} options={{ title: t('rent.title') }} />
        <Stack.Screen name="RoomForm" component={RoomFormScreen} />
        <Stack.Screen name="TenantForm" component={TenantFormScreen} />
        <Stack.Screen name="TenantDetail" component={TenantDetailScreen} />
        <Stack.Screen name="MoveOut" component={MoveOutScreen} />
        <Stack.Screen name="Reports" component={ReportsScreen} options={{ title: t('reports.title') }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: t('settings.title') }} />
        <Stack.Screen name="SetPin" component={SetPinScreen} options={{ title: t('lock.setTitle') }} />
        <Stack.Screen name="SignIn" component={SignInScreen} options={{ title: t('account.signIn') }} />
        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ title: t('account.forgotTitle') }} />
        <Stack.Screen name="Account" component={AccountScreen} options={{ title: t('account.title') }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
