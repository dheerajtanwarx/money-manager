import React, { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Card, Chips, EmptyState, Fab, Icon, Money, ProgressBar, StatusBadge, Txt } from '../../../components';
import { font, radius, spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { formatDate, monthEnd, monthKey, monthStart, todayISO } from '@mm/core/lib/date';
import type { RootScreenProps } from '../../../app/types';
import { listLoanDetails, type LoanDetail } from '@mm/core/features/emi/repo';
import { settingNumber, useSettings } from '../../settings/store';

export function LoansScreen({ navigation }: RootScreenProps<'Loans'>) {
  const { c } = useTheme();
  const settings = useSettings((s) => s.values);
  const [loans, setLoans] = useState<LoanDetail[]>([]);
  const [tab, setTab] = useState<'active' | 'closed'>('active');

  const load = useCallback(async () => setLoans(await listLoanDetails(todayISO(), settingNumber(settings, 'dueSoonDays'))), [settings]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const isClosed = (l: LoanDetail) => !!l.loan.closed || l.summary.closed;
  const active = loans.filter((l) => !isClosed(l));
  const visible = tab === 'active' ? active : loans.filter(isClosed);
  const m = monthKey(todayISO());
  const outstanding = active.reduce((s, l) => s + l.summary.outstanding, 0);
  const monthDue = active.reduce((s, l) => s + l.items.filter((i) => i.due_date >= monthStart(m) && i.due_date <= monthEnd(m)).reduce((x, i) => x + i.amount, 0), 0);
  const overdue = active.reduce((s, l) => s + l.summary.overdueAmount, 0);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <FlatList
        data={visible}
        keyExtractor={(l) => l.loan.id}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: 120 }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border }}>
              <Stat label={t('emi.outstanding')}><Money paise={outstanding} size="lg" /></Stat>
              <Stat label={t('emi.thisMonth')} border><Money paise={monthDue} size="lg" color={c.orange} /></Stat>
              <Stat label={t('emi.overdue')} border><Money paise={overdue} size="lg" color={overdue > 0 ? c.red : c.textMuted} /></Stat>
            </View>
            <Chips value={tab} onChange={setTab} options={[{ value: 'active', label: `${t('emi.active')} (${active.length})` }, { value: 'closed', label: t('emi.closedTab') }]} />
          </View>
        }
        renderItem={({ item: { loan, summary } }) => (
          <Card onPress={() => navigation.navigate('LoanDetail', { loanId: loan.id, name: loan.name })} accessibilityLabel={loan.name} style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.greenBg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="bank" color={c.green} />
              </View>
              <View style={{ flex: 1 }}>
                <Txt style={{ fontSize: font.lg }} bold numberOfLines={1}>{loan.name}</Txt>
                {loan.lender ? <Txt variant="muted">{loan.lender}</Txt> : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Money paise={loan.emi_amount} size="lg" />
                <Txt variant="small">{t('pdf.perMonth')}</Txt>
              </View>
            </View>
            <ProgressBar value={summary.paidCount / Math.max(1, loan.tenure)} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Txt variant="muted">{t('emi.paidOf', { paid: summary.paidCount, total: loan.tenure })}</Txt>
              {summary.next ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Txt variant="muted">{formatDate(summary.next.due_date)}</Txt>
                  <StatusBadge status={summary.next.status} />
                </View>
              ) : <StatusBadge status="paid" label={t('emi.closedBadge')} />}
            </View>
          </Card>
        )}
        ListEmptyComponent={<EmptyState message={t('emi.empty')} actionLabel={t('emi.add')} onAction={() => navigation.navigate('LoanForm', {})} />}
      />
      <Fab label={t('emi.add')} icon="bank-plus" onPress={() => navigation.navigate('LoanForm', {})} />
    </View>
  );
}

function Stat({ label, children, border }: { label: string; children: React.ReactNode; border?: boolean }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, padding: spacing.md, borderLeftWidth: border ? 1 : 0, borderColor: c.border }}>
      {children}
      <Txt variant="small">{label}</Txt>
    </View>
  );
}
