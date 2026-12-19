import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Worker, WorkerLeave, WorkerPayment } from '@mm/core/db/types';
import { formatDate, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import { t } from '@mm/core/i18n';
import { workerLedger } from '@mm/core/features/workers/logic';
import { monthLabel, paymentKindLabel, salaryLabel } from '@mm/core/features/workers/format';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch));

export function workerStatementHtml(w: Worker, payments: readonly WorkerPayment[], leaves: readonly WorkerLeave[], business: string): string {
  const rows = workerLedger(w, leaves, payments, todayISO());
  const last = rows[rows.length - 1];
  const ledger = rows.map((r) => `<tr><td>${monthLabel(r.month)}</td><td class="r">${formatINR(r.opening)}</td><td class="r">${formatINR(r.gross)}</td>
    <td class="r red">${r.deduction ? '−' + formatINR(r.deduction) : ''}${r.absentDays ? ` (${r.absentDays}d)` : ''}</td><td class="r">${formatINR(r.paid)}</td><td class="r"><b>${formatINR(r.closing)}</b></td></tr>`).join('');
  const pays = payments.map((p) => `<tr><td>${formatDate(p.date)}</td><td>${paymentKindLabel(p.kind)}</td><td>${p.period_month ? monthLabel(p.period_month) : ''}</td><td>${esc(p.note ?? '')}</td><td class="r">${formatINR(p.amount)}</td></tr>`).join('');
  const lvs = leaves.map((l) => `<tr><td>${formatDate(l.from_date)}</td><td>${formatDate(l.to_date)}</td><td class="r">${l.days}</td><td class="r">${formatINR(l.deduction_amount)}${l.is_manual ? ' *' : ''}</td><td>${esc(l.remark ?? '')}</td></tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,sans-serif;color:#1b2430;padding:24px;font-size:13px}
    h1{margin:0;color:#1a4fa8} h2{margin:4px 0 12px;font-weight:500} h3{margin:20px 0 6px}
    table{width:100%;border-collapse:collapse} th,td{border-bottom:1px solid #e1e5eb;padding:6px;text-align:left}
    th{background:#eef1f5} .r{text-align:right} .red{color:#b4232c} .box{padding:12px;border:1px solid #dce2e8;border-radius:8px;margin:12px 0}
  </style></head><body>
    <h1>${esc(business)}</h1>
    <h2>${t('staff.statementTitle')} — ${esc(w.name)}</h2>
    <div>${salaryLabel(w.salary_type, w.salary_amount)} · ${t('staff.joining')}: ${formatDate(w.joining_date)} · ${formatDate(todayISO())}</div>
    <div class="box">${last && last.closing >= 0 ? t('staff.balanceDue') : t('staff.advanceHeld')}: <b>${formatINR(Math.abs(last?.closing ?? 0))}</b></div>
    <h3>${t('staff.history')}</h3>
    <table><tr><th>${t('pdf.month')}</th><th class="r">${t('staff.opening')}</th><th class="r">${t('pdf.earned')}</th><th class="r">${t('pdf.leave')}</th><th class="r">${t('staff.paid')}</th><th class="r">${t('pdf.balance')}</th></tr>${ledger}</table>
    <h3>${t('staff.payments')}</h3>
    <table><tr><th>${t('common.date')}</th><th>${t('pdf.type')}</th><th>${t('pdf.month')}</th><th>${t('common.note')}</th><th class="r">${t('common.amount')}</th></tr>${pays}</table>
    <h3>${t('staff.leaves')}</h3>
    <table><tr><th>${t('pdf.left')}</th><th>${t('pdf.back')}</th><th class="r">${t('pdf.days')}</th><th class="r">${t('pdf.deduction')}</th><th>${t('pdf.remark')}</th></tr>${lvs}</table>
  </body></html>`;
}

export async function shareWorkerStatement(w: Worker, payments: readonly WorkerPayment[], leaves: readonly WorkerLeave[], business: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: workerStatementHtml(w, payments, leaves, business) });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: w.name, UTI: 'com.adobe.pdf' });
}
