import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, Card, Icon, Money, ProgressBar, StatusBadge, Txt } from '../../../components';
import { font, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { formatDate, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import type { RootScreenProps } from '../../../app/types';
import { loanDetail, setLoanClosed, type LoanDetail } from '@mm/core/features/emi/repo';
import { principalOutstanding } from '@mm/core/features/emi/logic';
import { rescheduleEmiReminders } from '../reminders';
import { settingNumber, useSettings } from '../../settings/store';
import { LinkedNotes } from '../../notes/LinkedNotes';

export function LoanDetailScreen({ route, navigation }: RootScreenProps<'LoanDetail'>) {
  const { loanId } = route.params;
  const { c } = useTheme();
  const settings = useSettings((s) => s.values);
  const [d, setD] = useState<LoanDetail | null>(null);

  const load = useCallback(async () => {
    const x = await loanDetail(loanId, todayISO(), settingNumber(settings, 'dueSoonDays'));
    if (!x) { navigation.goBack(); return; }
    setD(x);
  }, [loanId, settings, navigation]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: d?.loan.name ?? route.params.name,
      headerRight: () => (
        <Pressable onPress={() => navigation.navigate('LoanForm', { loanId })} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.edit')}>
          <Icon name="pencil" color={c.onBrand} />
        </Pressable>
      ),
    });
  }, [navigation, d?.loan.name, route.params.name, loanId, c.onBrand]);

  if (!d) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  const { loan, items, summary } = d;
  const principalLeft = loan.interest_rate && loan.principal ? principalOutstanding(loan.principal, loan.interest_rate, loan.emi_amount, summary.paidCount) : null;

  const toggleClosed = async () => {
    await setLoanClosed(loanId, !loan.closed);
    void rescheduleEmiReminders();
    await load();
  };

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <Card style={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Txt variant="muted">{t('emi.outstanding')}</Txt>
              <Money paise={summary.outstanding} size="xxl" />
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt variant="muted">{t('emi.totalPaid')}</Txt>
              <Money paise={summary.totalPaid} color={c.green} size="lg" />
            </View>
          </View>
          <ProgressBar value={summary.paidCount / Math.max(1, loan.tenure)} height={10} />
          <Txt bold>{t('emi.paidOf', { paid: summary.paidCount, total: loan.tenure })}</Txt>
          <Row label={t('emi.next')} value={summary.next ? `${formatDate(summary.next.due_date)} · ${formatINR(summary.next.balance)}` : t('emi.allPaid')} />
          {summary.overdueCount > 0 ? <Row label={t('emi.overdue')} value={`${summary.overdueCount} · ${formatINR(summary.overdueAmount)}`} color={c.red} /> : null}
          <Row label={t('emi.closing')} value={summary.expectedClosing ? formatDate(summary.expectedClosing) : '—'} />
          {principalLeft !== null ? <Row label={t('emi.principalLeft')} value={formatINR(principalLeft)} /> : null}
          {loan.lender ? <Row label={t('emi.lender')} value={loan.lender} /> : null}
        </Card>

        <Txt variant="label">{t('emi.schedule')}</Txt>
        <Card style={{ padding: 0 }}>
          {items.map((i) => (
            <Pressable key={i.id} onPress={() => navigation.navigate('EmiPay', { loanId, seq: i.seq })} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touch + 16, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : 'transparent' })}>
              <Txt bold style={{ width: 34, fontSize: font.md }} color={c.textMuted}>#{i.seq}</Txt>
              <View style={{ flex: 1 }}>
                <Txt bold>{formatDate(i.due_date)}</Txt>
                {i.paid > 0 && i.balance > 0 ? <Txt variant="small">{t('emi.paidAmount', { amount: formatINR(i.paid) })} · {t('emi.balance', { amount: formatINR(i.balance) })}</Txt> : null}
                {i.status === 'paid' && i.lastPaidDate ? <Txt variant="small">{formatDate(i.lastPaidDate)}</Txt> : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Money paise={i.amount} size="md" />
                <StatusBadge status={i.status} />
              </View>
            </Pressable>
          ))}
        </Card>

        <BigButton kind="outline" label={loan.closed ? t('emi.reopen') : t('emi.closeLoan')} onPress={() => void toggleClosed()} />
        <LinkedNotes type="loan" id={loanId} />
      </ScrollView>
      {summary.next && !loan.closed ? (
        <View style={{ padding: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
          <BigButton kind="red" label={`${t('emi.payNext')} · ${formatINR(summary.next.balance)}`} onPress={() => navigation.navigate('EmiPay', { loanId, seq: summary.next!.seq })} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
      <Txt variant="muted">{label}</Txt>
      <Txt bold color={color} style={{ flexShrink: 1, textAlign: 'right' }}>{value}</Txt>
    </View>
  );
}
