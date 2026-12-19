import type { Paise } from '../lib/money.ts';
import type { ISODate } from '../lib/date.ts';

export type Scope = 'home' | 'business';
export type TxType = 'income' | 'expense';
export type PayMode = 'cash' | 'upi' | 'bank' | 'card';

export interface Category { id: string; name: string; type: TxType; scope: Scope | null; is_default: number; sort: number; archived: number }
export interface Transaction { id: string; type: TxType; scope: Scope; amount: Paise; date: ISODate; category_id: string | null; mode: PayMode; note: string | null; attachment_uri: string | null; party_id: string | null; created_at: string }

export type SalaryType = 'monthly' | 'daily' | 'per_job';
export type WorkerPaymentKind = 'advance' | 'partial' | 'full' | 'bonus' | 'job';
export interface Worker { id: string; name: string; phone: string | null; salary_type: SalaryType; salary_amount: Paise; joining_date: ISODate; leaving_date: ISODate | null; scope: Scope; active: number; notes: string | null }
export interface WorkerPayment { id: string; worker_id: string; amount: Paise; date: ISODate; kind: WorkerPaymentKind; mode: PayMode; period_month: string | null; note: string | null }
export interface WorkerLeave { id: string; worker_id: string; from_date: ISODate; to_date: ISODate; days: number; deduction_amount: Paise; is_manual: number; remark: string | null }

export type DebtDirection = 'give' | 'take';
export type PartyKind = 'customer' | 'supplier' | 'family';
export interface Party {
  id: string; name: string; phone: string | null; note: string | null; relation: string | null; is_family: number; created_at: string;
  kind: PartyKind; interest_rate: number; interest_period: 'month' | 'year'; interest_from: ISODate | null; due_date: ISODate | null; updated_at: string | null;
}
export interface PartyEntry { id: string; party_id: string; kind: 'gave' | 'got'; amount: Paise; date: ISODate; note: string | null; attachment_uri: string | null; is_interest: number; created_at: string; source: string | null; source_id: string | null }
export interface Debt { id: string; party_id: string; direction: DebtDirection; principal: Paise; date: ISODate; rate: number; rate_period: 'month' | 'year'; due_date: ISODate | null; scope: Scope; status: 'open' | 'settled'; settled_date: ISODate | null; note: string | null; attachment_uri: string | null }
export interface DebtPayment { id: string; debt_id: string; amount: Paise; interest_part: Paise; date: ISODate; mode: PayMode; note: string | null }

export interface Note { id: string; title: string; body: string | null; date: ISODate; linked_type: 'worker' | 'tenant' | 'loan' | 'party' | null; linked_id: string | null }

export interface Loan { id: string; name: string; lender: string | null; principal: Paise; emi_amount: Paise; start_date: ISODate; due_day: number; tenure: number; interest_rate: number | null; scope: Scope; closed: number; remind: number; note: string | null }
export interface EmiInstallment { id: string; loan_id: string; seq: number; due_date: ISODate; amount: Paise }
export interface EmiPayment { id: string; installment_id: string; amount: Paise; date: ISODate; mode: PayMode; note: string | null }

export interface Room { id: string; name: string; rent: Paise; scope: Scope }
export interface Tenant { id: string; name: string; phone: string | null; room_id: string | null; move_in: ISODate; move_out: ISODate | null; rent: Paise; deposit: Paise; id_proof_uri: string | null; active: number; party_id: string | null; note: string | null }
export interface RentEntry { id: string; tenant_id: string; period_start: ISODate; period_end: ISODate; due_date: ISODate; amount: Paise; carried_in: Paise; prorated: number }
export interface RentPayment { id: string; rent_entry_id: string; amount: Paise; date: ISODate; mode: PayMode }

export interface LedgerRow { date: ISODate; direction: TxType; scope: Scope; amount: Paise; category: string; mode: string; title: string; source: string; source_id: string; sort_key: string }
