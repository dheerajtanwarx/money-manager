import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { Party, PartyEntry } from '@mm/core/db/types';
import { formatDate, todayISO } from '@mm/core/lib/date';
import { formatINR } from '@mm/core/lib/money';
import { t } from '@mm/core/i18n';
import { partyBalance, withRunningBalance } from '@mm/core/features/parties/logic';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch));

/** Builds a printable statement (HTML) for one party. */
export function statementHtml(party: Party, entries: readonly PartyEntry[], business: string): string {
  const rows = withRunningBalance(entries);
  const balance = partyBalance(entries);
  const gave = entries.filter((e) => e.kind === 'gave').reduce((s, e) => s + e.amount, 0);
  const got = entries.filter((e) => e.kind === 'got').reduce((s, e) => s + e.amount, 0);
  const label = balance > 0 ? t('parties.willGet') : balance < 0 ? t('parties.willGive') : t('parties.settledUp');
  const body = rows.map((r) => `
    <tr>
      <td>${formatDate(r.date)}</td>
      <td>${esc(r.note ?? '')}${r.is_interest ? ` ${t('pdf.interest')}` : ''}</td>
      <td class="r red">${r.kind === 'gave' ? formatINR(r.amount) : ''}</td>
      <td class="r green">${r.kind === 'got' ? formatINR(r.amount) : ''}</td>
      <td class="r">${formatINR(Math.abs(r.running))}${r.running > 0 ? ' Dr' : r.running < 0 ? ' Cr' : ''}</td>
    </tr>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,Roboto,sans-serif;color:#1b2430;padding:24px}
    h1{margin:0;color:#1a4fa8} h2{margin:4px 0 16px;font-weight:500}
    .box{display:flex;gap:24px;margin:16px 0;padding:12px;border:1px solid #dce2e8;border-radius:8px}
    table{width:100%;border-collapse:collapse;font-size:13px} th,td{border-bottom:1px solid #e1e5eb;padding:8px;text-align:left}
    th{background:#eef1f5} .r{text-align:right} .red{color:#b4232c} .green{color:#1b8a47} small{color:#5e6b7a}
  </style></head><body>
    <h1>${esc(business)}</h1>
    <h2>${t('parties.statementTitle')} — ${esc(party.name)}${party.phone ? ` (${esc(party.phone)})` : ''}</h2>
    <small>${formatDate(todayISO())}</small>
    <div class="box">
      <div>${t('parties.gave')}<br><b class="red">${formatINR(gave)}</b></div>
      <div>${t('parties.got')}<br><b class="green">${formatINR(got)}</b></div>
      <div>${label}<br><b>${formatINR(Math.abs(balance))}</b></div>
    </div>
    <table><thead><tr><th>${t('common.date')}</th><th>${t('common.note')}</th><th class="r">${t('parties.gave')}</th><th class="r">${t('parties.got')}</th><th class="r">${t('pdf.balance')}</th></tr></thead>
    <tbody>${body}</tbody></table>
  </body></html>`;
}

export async function shareStatement(party: Party, entries: readonly PartyEntry[], business: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: statementHtml(party, entries, business) });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: party.name, UTI: 'com.adobe.pdf' });
}
