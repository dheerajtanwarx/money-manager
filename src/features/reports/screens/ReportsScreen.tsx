import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { BigButton, Card, Chips, DateField, EmptyState, Money, Screen, Txt } from '../../../components';
import { spacing, useTheme } from '../../../theme';
import { t } from '@mm/core/i18n';
import { addDays, formatDate, monthKey, todayISO } from '@mm/core/lib/date';
import type { Scope } from '@mm/core/db/types';
import { formatINR } from '@mm/core/lib/money';
import { settingNumber, useSettings } from '../../settings/store';
import { useScopeLabel } from '../../settings/useScopeLabel';
import { categoryShares, monthlyTrend, presetRange, totalsByScope, type RangePreset } from '@mm/core/features/reports/logic';
import { loadReport, type ReportData } from '@mm/core/features/reports/repo';
import { RankedBars, TrendChart } from '../components/Charts';
import { shareCsv, sharePdf } from '../export';

export function ReportsScreen() {
  const { c } = useTheme();
  const settings = useSettings((s) => s.values);
  const scopeLabel = useScopeLabel();
  const today = todayISO();
  const [preset, setPreset] = useState<RangePreset>('month');
  const [custom, setCustom] = useState({ from: addDays(today, -30), to: today });
  const [scope, setScope] = useState<'all' | Scope>('all');
  const [dir, setDir] = useState<'expense' | 'income'>('expense');
  const [data, setData] = useState<ReportData | null>(null);
  const [busy, setBusy] = useState(false);
  const { from, to } = presetRange(preset, today, custom);

  const load = useCallback(async () => {
    const now = todayISO();
    const r = presetRange(preset, now, custom);
    setData(await loadReport(r.from, r.to, now, {
      dueSoonDays: settingNumber(settings, 'dueSoonDays'), rentOverdueAfterDays: settingNumber(settings, 'rentOverdueAfterDays'),
    }));
  }, [preset, custom, settings]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const view = data ? buildView(data, scope, monthKey(to)) : null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch { Alert.alert(t('reports.exportFailed')); } finally { setBusy(false); }
  };

  const exportPdf = () => data && view && run(() => sharePdf({ business: settings.businessName ?? '', from, to, ...view, data, scopeLabel }));
  const exportCsv = () => data && run(() => shareCsv(data, from, to, scopeLabel));

  const shares = dir === 'expense' ? view?.expenseShares : view?.incomeShares;
  const tot = view?.totals[scope];

  return (
    <Screen footer={
      <View style={{ flexDirection: 'row', gap: spacing.sm, flex: 1 }}>
        <BigButton kind="outline" label={busy ? t('reports.exporting') : t('reports.exportCsv')} onPress={() => void exportCsv()} disabled={busy || !data} style={{ flex: 1 }} />
        <BigButton label={busy ? t('reports.exporting') : t('reports.exportPdf')} onPress={() => void exportPdf()} disabled={busy || !data} style={{ flex: 1 }} />
      </View>
    }>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        <Chips value={preset} onChange={setPreset} options={(['today', 'week', 'month', 'lastMonth', 'year', 'custom'] as const).map((p) => ({ value: p, label: t(`reports.${p}`) }))} />
      </ScrollView>
      {preset === 'custom' ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}><DateField label={t('reports.from')} value={custom.from} onChange={(v) => setCustom((x) => ({ ...x, from: v }))} shortcuts={false} /></View>
          <View style={{ flex: 1 }}><DateField label={t('reports.to')} value={custom.to} onChange={(v) => setCustom((x) => ({ ...x, to: v }))} shortcuts={false} /></View>
        </View>
      ) : <Txt variant="muted">{t('reports.period', { from: formatDate(from), to: formatDate(to) })}</Txt>}
      <Chips value={scope} onChange={setScope} options={[{ value: 'all', label: t('reports.all') }, { value: 'home', label: scopeLabel('home') }, { value: 'business', label: scopeLabel('business') }]} />

      {!data || !view || !tot ? null : (
        <>
          {/* Headline numbers */}
          <Card style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row' }}>
              <Kpi label={t('reports.income')}><Money paise={tot.income} size="lg" color={c.green} /></Kpi>
              <Kpi label={t('reports.expense')}><Money paise={tot.expense} size="lg" color={c.red} /></Kpi>
            </View>
            <View style={{ height: 1, backgroundColor: c.border }} />
            <Kpi label={tot.net >= 0 ? t('reports.net') : t('reports.loss')}><Money paise={Math.abs(tot.net)} size="xxl" color={tot.net >= 0 ? c.green : c.red} /></Kpi>
          </Card>

          {scope === 'all' ? (
            <Card style={{ gap: spacing.sm }}>
              <Txt variant="title">{t('reports.byScope')}</Txt>
              {(['home', 'business'] as const).map((s) => (
                <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 }}>
                  <Txt bold style={{ flex: 1 }} numberOfLines={1}>{scopeLabel(s)}</Txt>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Txt variant="small">+{fmt(view.totals[s].income)} · −{fmt(view.totals[s].expense)}</Txt>
                    <Money paise={view.totals[s].net} size="md" tone="auto" signed />
                  </View>
                </View>
              ))}
            </Card>
          ) : null}

          <Card style={{ gap: spacing.md }}>
            <Txt variant="title">{dir === 'expense' ? t('reports.byCategory') : t('reports.byCategoryIncome')}</Txt>
            <Chips value={dir} onChange={setDir} options={[{ value: 'expense', label: t('reports.expense') }, { value: 'income', label: t('reports.income') }]} />
            {shares && shares.length ? <RankedBars data={shares} /> : <Txt variant="muted">{t('reports.noData')}</Txt>}
          </Card>

          <Card style={{ gap: spacing.md }}>
            <Txt variant="title">{t('reports.trend')}</Txt>
            <TrendChart key={to} data={view.trend} />
          </Card>

          <Card style={{ gap: spacing.sm }}>
            <Txt variant="title">{t('reports.salary')}</Txt>
            {data.salary.length === 0 ? <Txt variant="muted">{t('reports.salaryEmpty')}</Txt> : data.salary.map((s) => (
              <Line key={s.worker_id} label={s.name} sub={s.balance !== 0 ? `${s.balance > 0 ? t('reports.owedNow') : t('reports.advanceNow')} ${fmt(Math.abs(s.balance))}` : undefined}>
                <Money paise={s.paid} size="md" />
              </Line>
            ))}
          </Card>

          <Card style={{ gap: spacing.sm }}>
            <Txt variant="title">{t('reports.emi')}</Txt>
            {data.emi.length === 0 ? <Txt variant="muted">{t('reports.emiEmpty')}</Txt> : data.emi.map((l) => (
              <Line key={l.loan_id} label={l.name} sub={`${t('reports.emiOutstanding')} ${fmt(l.outstanding)}${l.overdueCount ? ` · ${t('reports.emiOverdue', { n: l.overdueCount })}` : ''}`} subColor={l.overdueCount ? c.red : undefined}>
                <Money paise={l.paidInRange} size="md" />
              </Line>
            ))}
            {data.emi.length ? <Txt variant="small">{t('reports.emiPaid')}</Txt> : null}
          </Card>

          {data.rent.expected > 0 || data.rent.collectedInRange > 0 ? (
            <Card style={{ gap: spacing.sm }}>
              <Txt variant="title">{t('reports.rent')}</Txt>
              <Line label={t('reports.rentExpected')}><Money paise={data.rent.expected} size="md" /></Line>
              <Line label={t('reports.rentPending')}><Money paise={data.rent.pending} size="md" color={data.rent.pending > 0 ? c.red : c.textMuted} /></Line>
              <Line label={t('reports.rentCollected')}><Money paise={data.rent.collectedInRange} size="md" color={c.green} /></Line>
            </Card>
          ) : null}

          {data.rows.length === 0 ? <EmptyState message={t('reports.noData')} /> : null}
        </>
      )}
    </Screen>
  );
}

const fmt = (p: number) => formatINR(p);

function buildView(data: ReportData, scope: 'all' | Scope, lastMonth: string) {
  const pick = <T extends { scope: Scope }>(rows: readonly T[]) => (scope === 'all' ? rows : rows.filter((r) => r.scope === scope));
  const rows = pick(data.rows);
  return {
    totals: totalsByScope(data.rows),
    expenseShares: categoryShares(rows, 'expense', 5, t('reports.other')),
    incomeShares: categoryShares(rows, 'income', 5, t('reports.other')),
    trend: monthlyTrend(pick(data.trendRows), lastMonth, 6),
  };
}

function Kpi({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={{ flex: 1, gap: 2 }}><Txt variant="small">{label}</Txt>{children}</View>;
}

function Line({ label, sub, subColor, children }: { label: string; sub?: string; subColor?: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 }}>
      <View style={{ flex: 1 }}>
        <Txt bold numberOfLines={1}>{label}</Txt>
        {sub ? <Txt variant="small" color={subColor}>{sub}</Txt> : null}
      </View>
      {children}
    </View>
  );
}
