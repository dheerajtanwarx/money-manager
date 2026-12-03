import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Money, Txt, BigButton } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '../../../i18n';
import { formatDate, todayISO } from '../../../lib/date';
import { loadDashboard, type DashboardData } from '../repo';
import { useSettings, settingNumber } from '../../settings/store';
import { MODULES, openModule as open, type TileKey } from '../../../app/modules';
import { useScopeLabel } from '../../settings/useScopeLabel';

export function DashboardScreen() {
  const { c } = useTheme();
  const nav = useNavigation();
  const settings = useSettings((s) => s.values);
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const today = todayISO();

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await loadDashboard(todayISO(), settingNumber(settings, 'dueSoonDays')));
    } finally {
      setRefreshing(false);
    }
  }, [settings]);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  const scopeLabel = useScopeLabel();
  const openModule = (key: TileKey) => open(nav, key);

  const a = data?.alerts;
  const net = (data?.today.income ?? 0) - (data?.today.expense ?? 0);
  const alerts = a ? [
    { show: a.overdueEmis > 0, label: t('dashboard.overdueEmis'), count: a.overdueEmis, amount: a.overdueEmiAmount, tone: c.red, bg: c.redBg, go: 'emi' as const },
    { show: a.emisDueSoon > 0, label: t('dashboard.emisDueSoon'), count: a.emisDueSoon, amount: a.emisDueSoonAmount, tone: c.orange, bg: c.orangeBg, go: 'emi' as const },
    { show: a.rentsDue > 0, label: t('dashboard.rentsDue'), count: a.rentsDue, amount: a.rentsDueAmount, tone: c.orange, bg: c.orangeBg, go: 'rentals' as const },
    { show: a.salaryOwed > 0, label: t('dashboard.salaryPending'), count: null, amount: a.salaryOwed, tone: c.orange, bg: c.orangeBg, go: 'workers' as const },
  ].filter((x) => x.show) : [];

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl * 2 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>

        {/* Today */}
        <Card onPress={() => openModule('dailybook')} accessibilityLabel={t('daily.title')}>
          <Txt variant="label">{t('dashboard.todayTitle')} · {formatDate(today)}  ›  {t('daily.title')}</Txt>
          <View style={{ flexDirection: 'row', marginTop: spacing.md }}>
            <Stat label={t('common.income')}><Money paise={data?.today.income ?? 0} tone="in" /></Stat>
            <Stat label={t('common.expense')}><Money paise={data?.today.expense ?? 0} tone="out" /></Stat>
            <Stat label={t('common.net')}><Money paise={net} tone="auto" /></Stat>
          </View>
        </Card>

        {/* Quick add */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <BigButton kind="red" label={t('dashboard.quickExpense')} onPress={() => nav.navigate('TxForm', { type: 'expense' })} style={{ flexBasis: '48%', flexGrow: 1 }} />
          <BigButton kind="green" label={t('dashboard.quickIncome')} onPress={() => nav.navigate('TxForm', { type: 'income' })} style={{ flexBasis: '48%', flexGrow: 1 }} />
          <BigButton kind="outline" label={t('dashboard.quickSale')} onPress={() => nav.navigate('TxForm', { type: 'income', categoryName: 'Kulfi Sale', scope: 'business', title: t('form.todaysSale') })} style={{ flexBasis: '48%', flexGrow: 1 }} />
          <BigButton kind="outline" label={t('dashboard.quickFamily')} onPress={() => openModule('family')} style={{ flexBasis: '48%', flexGrow: 1 }} />
          <BigButton kind="outline" label={t('dashboard.quickSalary')} onPress={() => openModule('workers')} style={{ flexBasis: '48%', flexGrow: 1 }} />
          <BigButton kind="outline" label={t('dashboard.quickNote')} onPress={() => openModule('notes')} style={{ flexBasis: '48%', flexGrow: 1 }} />
        </View>

        {/* This month, home vs business */}
        <Card>
          <Txt variant="label">{t('dashboard.monthTitle')}</Txt>
          {(['home', 'business'] as const).map((scope) => (
            <View key={scope} style={{ marginTop: spacing.md }}>
              <Txt variant="title">{scopeLabel(scope)}</Txt>
              <View style={{ flexDirection: 'row', marginTop: spacing.xs }}>
                <Stat label={t('common.income')}><Money paise={data?.month[scope].income ?? 0} tone="in" size="md" /></Stat>
                <Stat label={t('common.expense')}><Money paise={data?.month[scope].expense ?? 0} tone="out" size="md" /></Stat>
                <Stat label={t('common.net')}><Money paise={(data?.month[scope].income ?? 0) - (data?.month[scope].expense ?? 0)} tone="auto" size="md" /></Stat>
              </View>
            </View>
          ))}
        </Card>

        {/* Udhaar */}
        <Card onPress={() => openModule('debts')} accessibilityLabel={t('modules.debts')}>
          <Txt variant="label">{t('modules.debts')}</Txt>
          <View style={{ flexDirection: 'row', marginTop: spacing.md }}>
            <Stat label={t('dashboard.udhaarGet')}><Money paise={a?.udhaarGet ?? 0} tone="in" /></Stat>
            <Stat label={t('dashboard.udhaarGive')}><Money paise={a?.udhaarGive ?? 0} tone="out" /></Stat>
          </View>
        </Card>

        {/* Alerts */}
        <Txt variant="label">{t('dashboard.alertsTitle')}</Txt>
        {alerts.length === 0 ? (
          <Card tint={c.greenBg}><Txt color={c.green} bold>{t('dashboard.noAlerts')}</Txt></Card>
        ) : alerts.map((al) => (
          <Card key={al.label} tint={al.bg} onPress={() => openModule(al.go)} style={{ borderColor: al.tone }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Txt bold color={al.tone} style={{ flex: 1 }}>{al.label}{al.count !== null ? ` (${al.count})` : ''}</Txt>
              <Money paise={al.amount} color={al.tone} />
            </View>
          </Card>
        ))}

        {/* Module tiles */}
        <Txt variant="label">{t('dashboard.modulesTitle')}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {MODULES.map((m) => (
            <Card key={m.key} onPress={() => openModule(m.key)} accessibilityLabel={t(m.title)}
              style={{ flexBasis: '30%', flexGrow: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xl }}>
              <Txt style={{ fontSize: 30 }}>{m.icon}</Txt>
              <Txt bold style={{ textAlign: 'center' }}>{t(m.title)}</Txt>
            </Card>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt variant="muted">{label}</Txt>
      {children}
    </View>
  );
}
