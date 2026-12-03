import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme, type Theme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList, TabParamList, ModuleKey } from './types';
import { useTheme } from '../theme';
import { t, type StringKey } from '../i18n';
import { MODULES } from './modules';
import { DashboardScreen } from '../features/dashboard/screens/DashboardScreen';
import { MoreScreen } from '../features/dashboard/screens/MoreScreen';
import { PlaceholderScreen } from '../features/dashboard/screens/PlaceholderScreen';
import { TxListScreen } from '../features/expenses/screens/TxListScreen';
import { TxFormScreen } from '../features/expenses/screens/TxFormScreen';
import { DailyBookScreen } from '../features/dailybook/screens/DailyBookScreen';
import { FamilyScreen } from '../features/family/screens/FamilyScreen';
import { FamilyPersonScreen } from '../features/family/screens/FamilyPersonScreen';
import { ReceiveMoneyScreen } from '../features/family/screens/ReceiveMoneyScreen';
import { CategoriesScreen } from '../features/categories/screens/CategoriesScreen';

const Tab = createBottomTabNavigator<TabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();

function TabIcon({ emoji, focused }: { emoji: string; focused: boolean }) {
  return <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{emoji}</Text>;
}
const tabIcon = (emoji: string) => function Icon({ focused }: { focused: boolean }) {
  return <TabIcon emoji={emoji} focused={focused} />;
};

function Tabs() {
  const { c } = useTheme();
  return (
    <Tab.Navigator screenOptions={{
      tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.textMuted,
      tabBarStyle: { height: 64, paddingBottom: 8, paddingTop: 6, backgroundColor: c.surface, borderTopColor: c.border },
      tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
      headerStyle: { backgroundColor: c.surface }, headerTintColor: c.text, headerTitleStyle: { fontSize: 20, fontWeight: '700' },
    }}>
      <Tab.Screen name="HomeTab" component={DashboardScreen} options={{ title: t('app.name'), tabBarLabel: t('tabs.home'), tabBarIcon: tabIcon('🏠') }} />
      <Tab.Screen name="ExpensesTab" options={{ title: t('tabs.expenses'), tabBarIcon: tabIcon('🧾') }}>{() => <TxListScreen type="expense" />}</Tab.Screen>
      <Tab.Screen name="IncomeTab" options={{ title: t('tabs.income'), tabBarIcon: tabIcon('💰') }}>{() => <TxListScreen type="income" />}</Tab.Screen>
      <Tab.Screen name="ReportsTab" options={{ title: t('tabs.reports'), tabBarIcon: tabIcon('📊') }}>{() => <PlaceholderScreen phase={7} />}</Tab.Screen>
      <Tab.Screen name="MoreTab" component={MoreScreen} options={{ title: t('tabs.more'), tabBarIcon: tabIcon('☰') }} />
    </Tab.Navigator>
  );
}

function moduleMeta(key: ModuleKey): { title: StringKey; phase: number } {
  const m = MODULES.find((x) => x.key === key);
  return { title: m?.title ?? 'app.name', phase: m?.phase ?? 0 };
}

export function Navigation() {
  const { c, isDark } = useTheme();
  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme: Theme = { ...base, colors: { ...base.colors, primary: c.primary, background: c.bg, card: c.surface, text: c.text, border: c.border } };
  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: c.surface }, headerTintColor: c.text, headerTitleStyle: { fontSize: 20, fontWeight: '700' } }}>
        <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen name="TxForm" component={TxFormScreen} />
        <Stack.Screen name="DailyBook" component={DailyBookScreen} options={{ title: t('daily.title') }} />
        <Stack.Screen name="Family" component={FamilyScreen} options={{ title: t('family.title') }} />
        <Stack.Screen name="FamilyPerson" component={FamilyPersonScreen} />
        <Stack.Screen name="ReceiveMoney" component={ReceiveMoneyScreen} />
        <Stack.Screen name="Categories" component={CategoriesScreen} options={{ title: t('categories.title') }} />
        <Stack.Screen name="Module" options={({ route }) => ({ title: t(moduleMeta(route.params.module).title) })}>
          {({ route }) => <PlaceholderScreen phase={moduleMeta(route.params.module).phase} />}
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}
