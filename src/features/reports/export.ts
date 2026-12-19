import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { formatDate, todayISO, type ISODate } from '@mm/core/lib/date';
import { formatINR, toRupees } from '@mm/core/lib/money';
import { catName, t } from '@mm/core/i18n';
import { toCsv, type MonthPoint, type Share, type ScopeTotals } from '@mm/core/features/reports/logic';
import type { ReportData } from '@mm/core/features/reports/repo';
import { monthLabel } from '@mm/core/features/workers/format';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch));

export async function shareCsv(data: ReportData, from: ISODate, to: ISODate, scopeLabel: (s: 'home' | 'business') => string): Promise<void> {
  const header = t('reports.csvHeader').split(',');
  const rows = data.rows.map((r) => [formatDate(r.date), r.direction === 'income' ? t('reports.income') : t('reports.expense'), scopeLabel(r.scope), catName(r.category), r.title, r.mode, toRupees(r.amount), r.source]);
  const file = new File(Paths.cache, `report_${from}_${to}.csv`);
  if (file.exists) file.delete();
  file.create();
  // BOM so Excel opens ₹ and Hindi text correctly
  file.write('﻿' + toCsv(header, rows));
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: t('reports.exportCsv'), UTI: 'public.comma-separated-values-text' });
}

interface PdfInput {
  business: string; from: ISODate; to: ISODate;
  totals: { all: ScopeTotals; home: ScopeTotals; business: ScopeTotals };
  expenseShares: Share[]; incomeShares: Share[]; trend: MonthPoint[]; data: ReportData;
  scopeLabel: (s: 'home' | 'business') => string;
}

export function reportHtml(p: PdfInput): string {
  const money = (v: number) => formatINR(v);
  const scopeRow = (label: string, s: ScopeTotals) => `<tr><td>${esc(label)}</td><td class="r">${money(s.income)}</td><td class="r">${money(s.expense)}</td><td class="r ${s.net < 0 ? 'red' : 'green'}">${money(s.net)}</td></tr>`;
  const shareTable = (title: string, shares: Share[]) => shares.length ? `<h3>${esc(title)}</h3><table>${shares.map((s) => `
    <tr><td>${esc(catName(s.name))}</td><td style="width:45%"><div class="bar" style="width:${Math.max(1, s.pct)}%"></div></td><td class="r">${money(s.amount)}</td><td class="r">${Math.round(s.pct)}%</td></tr>`).join('')}</table>` : '';
  const d = p.data;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,sans-serif;color:#1b2430;padding:24px;font-size:13px}
    h1{margin:0;color:#1a4fa8} h2{margin:4px 0 4px;font-weight:500} h3{margin:20px 0 8px}
    table{width:100%;border-collapse:collapse} th,td{border-bottom:1px solid #e1e5eb;padding:6px 8px;text-align:left}
    th{background:#eef1f5} .r{text-align:right} .red{color:#b4232c} .green{color:#1b8a47} small{color:#5e6b7a}
    .bar{height:8px;background:#257de0;border-radius:4px}
  </style></head><body>
    <h1>${esc(p.business)}</h1>
    <h2>${t('reports.pdfTitle')}</h2>
    <small>${t('reports.period', { from: formatDate(p.from), to: formatDate(p.to) })} · ${formatDate(todayISO())}</small>
    <h3>${t('reports.byScope')}</h3>
    <table><tr><th></th><th class="r">${t('reports.income')}</th><th class="r">${t('reports.expense')}</th><th class="r">${t('reports.net')}</th></tr>
      ${scopeRow(p.scopeLabel('home'), p.totals.home)}${scopeRow(p.scopeLabel('business'), p.totals.business)}${scopeRow(t('reports.all'), p.totals.all)}</table>
    ${shareTable(t('reports.byCategory'), p.expenseShares)}
    ${shareTable(t('reports.byCategoryIncome'), p.incomeShares)}
    <h3>${t('reports.trend')}</h3>
    <table><tr><th></th><th class="r">${t('reports.income')}</th><th class="r">${t('reports.expense')}</th><th class="r">${t('reports.net')}</th></tr>
      ${p.trend.map((m) => `<tr><td>${monthLabel(m.month)}</td><td class="r">${money(m.income)}</td><td class="r">${money(m.expense)}</td><td class="r ${m.net < 0 ? 'red' : 'green'}">${money(m.net)}</td></tr>`).join('')}</table>
    ${d.salary.length ? `<h3>${t('reports.salary')}</h3><table><tr><th></th><th class="r">${t('reports.salary')}</th><th class="r">${t('reports.owedNow')}</th></tr>
      ${d.salary.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${money(s.paid)}</td><td class="r">${s.balance < 0 ? `${t('reports.advanceNow')} ` : ''}${money(Math.abs(s.balance))}</td></tr>`).join('')}</table>` : ''}
    ${d.emi.length ? `<h3>${t('reports.emi')}</h3><table><tr><th></th><th class="r">${t('reports.emiPaid')}</th><th class="r">${t('reports.emiOutstanding')}</th></tr>
      ${d.emi.map((l) => `<tr><td>${esc(l.name)}${l.overdueCount ? ` <span class="red">(${t('reports.emiOverdue', { n: l.overdueCount })})</span>` : ''}</td><td class="r">${money(l.paidInRange)}</td><td class="r">${money(l.outstanding)}</td></tr>`).join('')}</table>` : ''}
    ${d.rent.expected || d.rent.collectedInRange ? `<h3>${t('reports.rent')}</h3><table>
      <tr><td>${t('reports.rentExpected')}</td><td class="r">${money(d.rent.expected)}</td></tr>
      <tr><td>${t('reports.rentPending')}</td><td class="r red">${money(d.rent.pending)}</td></tr>
      <tr><td>${t('reports.rentCollected')}</td><td class="r green">${money(d.rent.collectedInRange)}</td></tr></table>` : ''}
  </body></html>`;
}

export async function sharePdf(p: PdfInput): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: reportHtml(p) });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: t('reports.pdfTitle'), UTI: 'com.adobe.pdf' });
}
