import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { BrandHeader, Card, CardLink, Group, ListItem, Money, ModuleGrid, OverlapCard, SectionTitle, SplitStat, Txt, type IconName } from '../../../components';
import { shadow, spacing, useTheme } from '../../../theme';
import { formatINR } from '@mm/core/lib/money';
import { t } from '@mm/core/i18n';
import { formatDate, todayISO } from '@mm/core/lib/date';
import { loadDashboard, type DashboardData } from '@mm/core/features/dashboard/repo';
import { useSettings, settingNumber } from '../../settings/store';
import { openModule as open, type TileKey } from '../../../app/modules';
import { useScopeLabel } from '../../settings/useScopeLabel';

export function DashboardScreen() {
  const { c, isDark } = useTheme();
  const nav = useNavigation();
  const settings = useSettings((s) => s.values);
  const [data, setData] = useState<DashboardData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const today = todayISO();

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setData(await loadDashboard(todayISO(), settingNumber(settings, 'dueSoonDays'), settingNumber(settings, 'rentOverdueAfterDays')));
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
    { show: a.overdueEmis > 0, icon: 'bank-off-outline' as const, label: t('dashboard.overdueEmis'), count: a.overdueEmis, amount: a.overdueEmiAmount, tone: c.red, go: 'emi' as const },
    { show: a.emisDueSoon > 0, icon: 'bank-outline' as const, label: t('dashboard.emisDueSoon'), count: a.emisDueSoon, amount: a.emisDueSoonAmount, tone: c.orange, go: 'emi' as const },
    { show: a.rentsDue > 0, icon: 'home-clock-outline' as const, label: t('dashboard.rentsDue'), count: a.rentsDue, amount: a.rentsDueAmount, tone: c.orange, go: 'rentals' as const },
    { show: a.salaryOwed > 0, icon: 'account-cash-outline' as const, label: t('dashboard.salaryPending'), count: null, amount: a.salaryOwed, tone: c.orange, go: 'workers' as const },
  ].filter((x) => x.show) : [];

  const quick: { key: string; label: string; icon: IconName; color: string; tint: string; onPress: () => void }[] = [
    { key: 'sale', label: t('form.todaysSale'), icon: 'ice-pop', color: '#C2185B', tint: '#FCE4EE',
      onPress: () => nav.navigate('TxForm', { type: 'income', categoryName: 'Kulfi Sale', scope: 'business', title: t('form.todaysSale') }) },
    { key: 'expense', label: t('common.expense'), icon: 'cash-minus', color: c.red, tint: '#FDECEC', onPress: () => nav.navigate('TxForm', { type: 'expense' }) },
    { key: 'income', label: t('common.income'), icon: 'cash-plus', color: c.green, tint: '#E7F5EC', onPress: () => nav.navigate('TxForm', { type: 'income' }) },
    { key: 'family', label: t('more.family'), icon: 'account-heart-outline', color: '#7B3FB5', tint: '#F1E8FA', onPress: () => openModule('family') },
    { key: 'staff', label: t('more.staff'), icon: 'account-hard-hat-outline', color: '#8A6D12', tint: '#FBF3DA', onPress: () => openModule('workers') },
    { key: 'rent', label: t('more.rentals'), icon: 'home-city-outline', color: '#C26A0A', tint: '#FDF0DF', onPress: () => openModule('rentals') },
    { key: 'emi', label: t('more.loans'), icon: 'bank-outline', color: '#13803D', tint: '#E7F5EC', onPress: () => openModule('emi') },
    { key: 'note', label: t('more.notes'), icon: 'note-edit-outline', color: '#0E7C86', tint: '#E0F4F5', onPress: () => nav.navigate('NoteForm', {}) },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BrandHeader actions={[{ icon: 'chart-box-outline', label: t('reports.title'), onPress: () => nav.navigate('Reports') }]} />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>

        {/* Today */}
        <OverlapCard>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
            <Txt variant="label">{t('dashboard.todayTitle')} · {formatDate(today)}</Txt>
            <Money paise={net} tone="auto" size="md" signed />
          </View>
          <SplitStat
            left={{ label: t('daily.todayIn'), value: <Money paise={data?.today.income ?? 0} color={c.green} size="xl" /> }}
            right={{ label: t('daily.todayOut'), value: <Money paise={data?.today.expense ?? 0} color={c.red} size="xl" /> }} />
          <CardLink label={t('daily.title')} onPress={() => openModule('cashbook')} />
        </OverlapCard>

        <View style={{ padding: spacing.md, gap: spacing.md }}>
          {/* Quick actions */}
          <Card style={{ paddingVertical: spacing.lg, paddingHorizontal: spacing.xs }}>
            <ModuleGrid tiles={quick} onPress={(k) => quick.find((q) => q.key === k)?.onPress()} />
          </Card>

          {/* Udhaar */}
          <View style={[{ backgroundColor: c.surface, borderRadius: 8 }, cardShadow(isDark, c.border)]}>
            <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}><Txt variant="label">{t('modules.debts')}</Txt></View>
            <SplitStat
              left={{ label: t('dashboard.udhaarGive'), value: <Money paise={a?.udhaarGive ?? 0} color={c.green} size="lg" /> }}
              right={{ label: t('dashboard.udhaarGet'), value: <Money paise={a?.udhaarGet ?? 0} color={c.red} size="lg" /> }} />
            <CardLink label={t('tabs.parties')} onPress={() => openModule('parties')} />
          </View>

          {/* Needs attention */}
          <SectionTitle>{t('dashboard.alertsTitle')}</SectionTitle>
          <Group>
            {alerts.length === 0 ? (
              <ListItem icon="check-circle-outline" iconColor={c.green} title={t('dashboard.noAlerts')} chevron={false} />
            ) : alerts.map((al) => (
              <ListItem key={al.label} icon={al.icon} iconColor={al.tone} title={`${al.label}${al.count !== null ? ` (${al.count})` : ''}`}
                right={<Money paise={al.amount} color={al.tone} size="md" />} onPress={() => openModule(al.go)} />
            ))}
          </Group>

          {/* This month */}
          <SectionTitle>{t('dashboard.monthTitle')}</SectionTitle>
          <Group>
            {(['home', 'business'] as const).map((scope) => {
              const m = data?.month[scope];
              const n = (m?.income ?? 0) - (m?.expense ?? 0);
              return (
                <ListItem key={scope} icon={scope === 'home' ? 'home-outline' : 'storefront-outline'} title={scopeLabel(scope)}
                  subtitle={`${t('common.income')} ${formatINR(m?.income ?? 0)}  ·  ${t('common.expense')} ${formatINR(m?.expense ?? 0)}`}
                  right={<Money paise={n} tone="auto" size="md" signed />} onPress={() => nav.navigate('Reports')} />
              );
            })}
          </Group>
        </View>
      </ScrollView>
    </View>
  );
}

function cardShadow(isDark: boolean, border: string) {
  return isDark ? { borderWidth: 1, borderColor: border } : shadow;
}
