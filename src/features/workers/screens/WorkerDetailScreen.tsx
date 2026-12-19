import React, { useCallback, useLayoutEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, Card, Icon, Money, StatusBadge, Txt, confirmDelete, useToast } from '../../../components';
import { font, radius, spacing, touch, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addMonthsKey, formatDate, monthKey, todayISO, type MonthKey } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import type { Worker, WorkerLeave, WorkerPayment } from '@mm/core/db/types';
import type { RootScreenProps } from '../../../app/types';
import { deleteLeave, deletePayment, getWorker, markMonthSettled, restoreLeave, restorePayment, savePayment, unsettleMonth, workerData } from '@mm/core/features/workers/repo';
import { absentRange, paymentMonth, workerLedger, type MonthLedger } from '@mm/core/features/workers/logic';
import { monthLabel, paymentKindLabel, salaryLabel } from '@mm/core/features/workers/format';
import { shareWorkerStatement } from '../statement';
import { useSettings } from '../../settings/store';
import { LinkedNotes } from '../../notes/LinkedNotes';

export function WorkerDetailScreen({ route, navigation }: RootScreenProps<'WorkerDetail'>) {
  const { workerId } = route.params;
  const { c } = useTheme();
  const showToast = useToast((s) => s.show);
  const business = useSettings((s) => s.values.businessName) ?? '';
  const today = todayISO();
  const [worker, setWorker] = useState<Worker | null>(null);
  const [payments, setPayments] = useState<WorkerPayment[]>([]);
  const [leaves, setLeaves] = useState<WorkerLeave[]>([]);
  const [settled, setSettled] = useState<Set<string>>(new Set());
  const [month, setMonth] = useState<MonthKey>(monthKey(today));

  const load = useCallback(async () => {
    const w = await getWorker(workerId);
    if (!w) { navigation.goBack(); return; }
    const d = await workerData(workerId);
    setWorker(w); setPayments(d.payments); setLeaves(d.leaves); setSettled(new Set(d.settled.map((s) => s.month)));
  }, [workerId, navigation]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useLayoutEffect(() => {
    navigation.setOptions({
      title: worker?.name ?? route.params.name,
      headerRight: () => (
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={t('staff.share')}
            onPress={() => { if (worker) void shareWorkerStatement(worker, payments, leaves, business); }}>
            <Icon name="share-variant" color={c.onBrand} />
          </Pressable>
          <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.edit')} onPress={() => navigation.navigate('WorkerForm', { workerId })}>
            <Icon name="pencil" color={c.onBrand} />
          </Pressable>
        </View>
      ),
    });
  }, [navigation, worker, payments, leaves, business, workerId, route.params.name, c]);

  if (!worker) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  const rows = workerLedger(worker, leaves, payments, today);
  const firstMonth = rows[0]?.month ?? month;
  const lastMonth = rows[rows.length - 1]?.month ?? month;
  const row: MonthLedger | undefined = rows.find((r) => r.month === month);
  const isSettled = settled.has(month);
  const isCurrent = month === monthKey(today);
  const monthPayments = payments.filter((p) => paymentMonth(p) === month);
  const monthLeaves = leaves.filter((l) => {
    const r = absentRange(l);
    return monthKey(l.from_date) === month || (r !== null && monthKey(r.start) <= month && monthKey(r.end) >= month);
  });

  const settle = () => {
    if (!row) return;
    const owed = row.closing;
    const msg = owed > 0 ? t('staff.settleConfirm', { amount: formatINR(owed), month: monthLabel(month) }) : t('staff.settleConfirmZero', { month: monthLabel(month) });
    Alert.alert(t('staff.settleMonth'), msg, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.save'), onPress: async () => {
        if (owed > 0) {
          await savePayment({ worker_id: workerId, amount: owed, date: today, kind: 'full', mode: 'cash', period_month: month, note: null });
        }
        await markMonthSettled(workerId, month, owed > 0 ? 0 : owed);
        await load();
      } },
    ]);
  };

  const removePayment = async (p: WorkerPayment) => {
    if (!(await confirmDelete())) return;
    const row2 = await deletePayment(p.id);
    if (row2) showToast(t('common.deleted'), async () => { await restorePayment(row2); await load(); });
    await load();
  };
  const removeLeave = async (l: WorkerLeave) => {
    if (!(await confirmDelete())) return;
    const row2 = await deleteLeave(l.id);
    if (row2) showToast(t('common.deleted'), async () => { await restoreLeave(row2); await load(); });
    await load();
  };

  const closing = row?.closing ?? 0;

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
        <Txt variant="muted" style={{ textAlign: 'center' }}>{salaryLabel(worker.salary_type, worker.salary_amount)} · {t('staff.joining')} {formatDate(worker.joining_date)}</Txt>

        {/* Month switcher */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <MonthArrow icon="chevron-left" disabled={month <= firstMonth} onPress={() => setMonth(addMonthsKey(month, -1))} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Txt variant="title">{monthLabel(month)}</Txt>
            {isCurrent ? <Txt variant="small">({t('staff.soFar')})</Txt> : null}
          </View>
          <MonthArrow icon="chevron-right" disabled={month >= lastMonth} onPress={() => setMonth(addMonthsKey(month, 1))} />
        </View>

        {/* Ledger card */}
        <Card style={{ gap: spacing.sm }}>
          <Line label={t('staff.opening')} amount={row?.opening ?? 0} />
          <Line label={t('staff.earned', { days: row?.employedDays ?? 0 })} amount={row?.gross ?? 0} />
          {row && row.deduction > 0 ? <Line label={t('staff.deduction', { days: row.absentDays })} amount={-row.deduction} color={c.red} /> : null}
          {row && row.bonus > 0 ? <Line label={t('staff.bonus')} amount={row.bonus} note={t('staff.paid')} /> : null}
          <Line label={t('staff.paid')} amount={-(row?.paid ?? 0)} />
          <View style={{ height: 1, backgroundColor: c.border, marginVertical: spacing.xs }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Txt variant="title">{closing > 0 ? t('staff.balanceDue') : closing < 0 ? t('staff.advanceHeld') : t('staff.allClear')}</Txt>
            <Money paise={Math.abs(closing)} color={closing > 0 ? c.orange : closing < 0 ? c.primary : c.green} size="xxl" />
          </View>
          {isSettled ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <StatusBadge status="paid" label={t('staff.settled')} />
              <Pressable onPress={async () => { await unsettleMonth(workerId, month); await load(); }} hitSlop={10} accessibilityRole="button">
                <Txt bold color={c.primary}>{t('staff.unsettle')}</Txt>
              </Pressable>
            </View>
          ) : (
            <BigButton kind="outline" label={t('staff.settleMonth')} onPress={settle} />
          )}
        </Card>

        {/* This month's activity */}
        <Txt variant="label">{t('staff.payments')} · {t('staff.leaves')}</Txt>
        {monthPayments.length === 0 && monthLeaves.length === 0 ? <Txt variant="muted">{t('staff.noActivity')}</Txt> : null}
        {monthPayments.map((p) => (
          <ActivityRow key={p.id} icon="cash" color={c.green}
            title={`${paymentKindLabel(p.kind)}${p.note ? ` · ${p.note}` : ''}`}
            subtitle={`${formatDate(p.date)} · ${t(`modes.${p.mode}`)}${p.period_month && p.period_month !== monthKey(p.date) ? ` · ${monthLabel(p.period_month)}` : ''}`}
            amount={p.amount}
            onPress={() => navigation.navigate('WorkerPayment', { workerId, id: p.id })}
            onLongPress={() => void removePayment(p)} />
        ))}
        {monthLeaves.map((l) => (
          <ActivityRow key={l.id} icon="bag-suitcase" color={c.orange}
            title={`${t('staff.leaveRow', { from: formatDate(l.from_date), to: formatDate(l.to_date) })}`}
            subtitle={`${l.days} ${t('staff.absentDays').toLowerCase()}${l.is_manual ? ` · ${t('staff.manual')}` : ''}${l.remark ? ` · ${l.remark}` : ''}`}
            amount={-l.deduction_amount}
            onPress={() => navigation.navigate('WorkerLeave', { workerId, id: l.id })}
            onLongPress={() => void removeLeave(l)} />
        ))}

        {/* Month by month */}
        <Txt variant="label" style={{ marginTop: spacing.md }}>{t('staff.history')}</Txt>
        <Card style={{ padding: 0 }}>
          {[...rows].reverse().map((r) => (
            <Pressable key={r.month} onPress={() => setMonth(r.month)} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, minHeight: touch + 4, borderBottomWidth: 1, borderColor: c.border, backgroundColor: r.month === month ? c.surfaceAlt : 'transparent' }}>
              <Txt style={{ flex: 1 }} bold={r.month === month}>{monthLabel(r.month)} {settled.has(r.month) ? '✓' : ''}</Txt>
              <Money paise={Math.abs(r.closing)} color={r.closing > 0 ? c.orange : r.closing < 0 ? c.primary : c.textMuted} size="md" />
            </Pressable>
          ))}
        </Card>

        <View style={{ marginTop: spacing.md }}><LinkedNotes type="worker" id={workerId} /></View>
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.md, backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border }}>
        <BigButton kind="outline" label={t('staff.addLeave')} style={{ flex: 1 }} onPress={() => navigation.navigate('WorkerLeave', { workerId })} />
        <BigButton kind="red" label={t('staff.pay')} style={{ flex: 1 }} onPress={() => navigation.navigate('WorkerPayment', { workerId, month })} />
      </View>
    </SafeAreaView>
  );
}

function Line({ label, amount, color, note }: { label: string; amount: number; color?: string; note?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 }}>
      <Txt style={{ fontSize: font.md }} color={c.textMuted}>{label}{note ? ` (${note})` : ''}</Txt>
      <Txt bold color={color ?? c.text} style={{ fontSize: font.md }}>{amount < 0 ? '− ' : ''}{formatINR(Math.abs(amount))}</Txt>
    </View>
  );
}

function MonthArrow({ icon, onPress, disabled }: { icon: 'chevron-left' | 'chevron-right'; onPress: () => void; disabled: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
      style={{ width: touch, height: touch, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
      <Icon name={icon} size={28} color={c.text} />
    </Pressable>
  );
}

function ActivityRow({ icon, color, title, subtitle, amount, onPress, onLongPress }: {
  icon: 'cash' | 'bag-suitcase'; color: string; title: string; subtitle: string; amount: number; onPress: () => void; onLongPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: pressed ? c.surfaceAlt : c.surface, borderWidth: 1, borderColor: c.border })}>
      <Icon name={icon} size={26} color={color} />
      <View style={{ flex: 1 }}>
        <Txt bold numberOfLines={1}>{title}</Txt>
        <Txt variant="muted" numberOfLines={1}>{subtitle}</Txt>
      </View>
      <Txt bold color={amount < 0 ? c.red : c.text}>{amount < 0 ? '− ' : ''}{formatINR(Math.abs(amount))}</Txt>
    </Pressable>
  );
}
