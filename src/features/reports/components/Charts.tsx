import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Money, Txt } from '../../../components';
import { radius, spacing, useTheme } from '../../../theme';
import { catName, t } from '@mm/core/i18n';
import { formatINR } from '@mm/core/lib/money';
import { niceMax, type MonthPoint, type Share } from '@mm/core/features/reports/logic';
import { monthLabel } from '@mm/core/features/workers/format';

/**
 * Ranked horizontal bars (largest first, one hue) — easier to compare than pie slices.
 * Each row: name · bar · amount and share. Names and figures use text colours, not the series colour.
 */
export function RankedBars({ data }: { data: readonly Share[] }) {
  const { c } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.amount));
  return (
    <View style={{ gap: spacing.md }}>
      {data.map((d) => (
        <View key={d.name} accessible accessibilityLabel={`${catName(d.name)} ${formatINR(d.amount)} ${Math.round(d.pct)}%`} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
            <Txt bold style={{ flex: 1 }} numberOfLines={1}>{catName(d.name)}</Txt>
            <Txt>{formatINR(d.amount)} <Txt variant="small">· {Math.round(d.pct)}%</Txt></Txt>
          </View>
          <View style={{ height: 10, backgroundColor: c.chartGrid, borderRadius: 4, overflow: 'hidden' }}>
            <View style={{ width: `${(d.amount / max) * 100}%`, minWidth: d.amount > 0 ? 4 : 0, height: '100%', backgroundColor: c.chart1, borderRadius: 4 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const PLOT_H = 150;

/**
 * Grouped columns: income (series 1) and expense (series 2) per month on one shared axis.
 * Tap a month to see its exact numbers (the touch equivalent of a hover tooltip).
 */
export function TrendChart({ data }: { data: readonly MonthPoint[] }) {
  const { c } = useTheme();
  const [sel, setSel] = useState<number>(data.length - 1);
  const top = niceMax(Math.max(0, ...data.flatMap((d) => [d.income, d.expense])));
  const picked = data[sel] ?? data[data.length - 1];
  const ticks = [top, top / 2, 0];
  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', gap: spacing.lg }}>
        <Legend color={c.chart1} label={t('reports.income')} />
        <Legend color={c.chart2} label={t('reports.expense')} />
      </View>

      <View style={{ flexDirection: 'row' }}>
        {/* y-axis labels */}
        <View style={{ height: PLOT_H, justifyContent: 'space-between', paddingRight: spacing.xs }}>
          {ticks.map((v) => <Txt key={v} variant="small">{shortINR(v)}</Txt>)}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ height: PLOT_H, flexDirection: 'row', alignItems: 'flex-end' }}>
            {/* recessive gridlines */}
            {ticks.map((v, i) => (
              <View key={v} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: i === 0 ? 0 : i === 1 ? PLOT_H / 2 : PLOT_H - 1, height: 1, backgroundColor: i === 2 ? c.border : c.chartGrid }} />
            ))}
            {data.map((d, i) => (
              <Pressable key={d.month} onPress={() => setSel(i)} accessibilityRole="button" accessibilityState={{ selected: i === sel }}
                accessibilityLabel={`${monthLabel(d.month)}: ${t('reports.income')} ${formatINR(d.income)}, ${t('reports.expense')} ${formatINR(d.expense)}`}
                style={{ flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2,
                  backgroundColor: i === sel ? c.surfaceAlt : 'transparent', borderRadius: radius.sm }}>
                <Bar value={d.income} top={top} color={c.chart1} />
                <Bar value={d.expense} top={top} color={c.chart2} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            {data.map((d, i) => (
              <Txt key={d.month} variant="small" bold={i === sel} style={{ flex: 1, textAlign: 'center' }}>{monthLabel(d.month).slice(0, 3)}</Txt>
            ))}
          </View>
        </View>
      </View>

      {picked ? (
        <View style={{ backgroundColor: c.surfaceAlt, borderRadius: radius.sm, padding: spacing.md, gap: 4 }}>
          <Txt bold>{monthLabel(picked.month)}</Txt>
          <Row swatch={c.chart1} label={t('reports.income')}><Money paise={picked.income} size="md" /></Row>
          <Row swatch={c.chart2} label={t('reports.expense')}><Money paise={picked.expense} size="md" /></Row>
          <Row label={picked.net >= 0 ? t('reports.net') : t('reports.loss')}><Money paise={Math.abs(picked.net)} size="md" color={picked.net >= 0 ? c.green : c.red} /></Row>
        </View>
      ) : null}
      <Txt variant="small">{t('reports.trendHint')}</Txt>
    </View>
  );
}

function Bar({ value, top, color }: { value: number; top: number; color: string }) {
  const h = value > 0 ? Math.max(3, (value / top) * PLOT_H) : 0;
  // 4px rounded data-end, square at the baseline
  return <View style={{ width: 10, height: h, backgroundColor: color, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />;
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} />
      <Txt variant="small">{label}</Txt>
    </View>
  );
}

function Row({ swatch, label, children }: { swatch?: string; label: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: swatch ?? 'transparent' }} />
      <Txt style={{ flex: 1 }}>{label}</Txt>
      {children}
    </View>
  );
}

/** Compact Indian axis labels: ₹500, ₹2.5K, ₹1.2L, ₹3Cr. */
export function shortINR(paise: number): string {
  const r = paise / 100;
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
  if (r >= 1e7) return `₹${f(r / 1e7)}Cr`;
  if (r >= 1e5) return `₹${f(r / 1e5)}L`;
  if (r >= 1e3) return `₹${f(r / 1e3)}K`;
  return `₹${f(r)}`;
}
