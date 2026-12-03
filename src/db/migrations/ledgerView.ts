/*
 * v_ledger: the single source for all totals, the Daily Book and reports.
 * Each money movement appears exactly once:
 *   - salary / EMI / rent / debt-interest live in their own tables and are NOT copied to transactions;
 *   - debt principal (lent/borrowed, incl. family money to be returned) is a balance movement and is excluded.
 * `title` is a short human label for list rows.
 */
export const LEDGER_VIEW = `
DROP VIEW IF EXISTS v_ledger;
CREATE VIEW v_ledger AS
  SELECT t.date, t.type AS direction, t.scope, t.amount,
         COALESCE(c.name, 'Other') AS category, t.mode,
         COALESCE(NULLIF(t.note, ''), pa.name, c.name, 'Other') AS title,
         'transactions' AS source, t.id AS source_id, t.created_at AS sort_key
    FROM transactions t
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN parties pa ON pa.id = t.party_id
  UNION ALL
  SELECT p.date, 'expense', w.scope, p.amount, 'Salary', p.mode, w.name, 'worker_payments', p.id, p.id
    FROM worker_payments p JOIN workers w ON w.id = p.worker_id
  UNION ALL
  SELECT p.date, 'expense', l.scope, p.amount, 'EMI', p.mode, l.name, 'emi_payments', p.id, p.id
    FROM emi_payments p JOIN emi_installments i ON i.id = p.installment_id JOIN loans l ON l.id = i.loan_id
  UNION ALL
  SELECT p.date, 'income', COALESCE(r.scope, 'home'), p.amount, 'Rent', p.mode, tn.name, 'rent_payments', p.id, p.id
    FROM rent_payments p JOIN rent_entries e ON e.id = p.rent_entry_id
    JOIN tenants tn ON tn.id = e.tenant_id LEFT JOIN rooms r ON r.id = tn.room_id
  UNION ALL
  SELECT p.date, CASE d.direction WHEN 'give' THEN 'income' ELSE 'expense' END, d.scope,
         p.interest_part, 'Interest', p.mode, pa.name, 'debt_payments', p.id, p.id
    FROM debt_payments p JOIN debts d ON d.id = p.debt_id JOIN parties pa ON pa.id = d.party_id
   WHERE p.interest_part > 0;
`;
