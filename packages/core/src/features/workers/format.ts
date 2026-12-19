import dayjs from 'dayjs';
import { t } from '../../i18n/index.ts';
import { formatINR, type Paise } from '../../lib/money.ts';
import type { SalaryType, PaymentKind } from './logic.ts';

export function salaryLabel(type: SalaryType, amount: Paise): string {
  const a = formatINR(amount);
  return type === 'monthly' ? t('staff.perMonth', { amount: a }) : type === 'daily' ? t('staff.perDay', { amount: a }) : t('staff.perJob', { amount: a });
}

export function monthLabel(month: string): string {
  return dayjs(month + '-01').format('MMMM YYYY');
}

export function paymentKindLabel(k: PaymentKind): string {
  return { advance: t('staff.advanceKind'), partial: t('staff.partial'), full: t('staff.full'), bonus: t('staff.bonusKind'), job: t('staff.job') }[k];
}
