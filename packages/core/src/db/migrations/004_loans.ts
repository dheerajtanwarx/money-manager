/** EMI reminders per loan, notes on loans and EMI payments. */
export const migration004 = `
ALTER TABLE loans ADD COLUMN remind INTEGER NOT NULL DEFAULT 1;
ALTER TABLE loans ADD COLUMN note TEXT;
ALTER TABLE emi_payments ADD COLUMN note TEXT;
CREATE INDEX IF NOT EXISTS idx_emi_loan ON emi_installments(loan_id, seq);
CREATE INDEX IF NOT EXISTS idx_emipay_inst ON emi_payments(installment_id);
`;
