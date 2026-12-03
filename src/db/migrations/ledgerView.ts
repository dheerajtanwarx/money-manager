/*
 * v_ledger: the single source for all totals, the Daily Book and reports.
 * Each money movement appears exactly once:
 *   - salary / EMI / rent / debt-interest live in their own tables and are NOT copied to transactions;
 *   - debt principal (lent/borrowed, incl. family money to be returned) is a balance movement and is excluded.
 * `title` is a short human label for list rows.
 */
/** Version used by migration 002 (kept unchanged: shipped migrations are never edited). */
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

/**
 * Version 2 (migration 005): rent collected is money "got" in a tenant's khata.
 * Any non-interest "got" entry on a party linked to a tenant counts as Rent income,
 * under the room's Home/Business scope. Rent charges ("gave") are not income until collected.
 */
export const LEDGER_VIEW_V2 = LEDGER_VIEW.replace(
  `   WHERE p.interest_part > 0;`,
  `   WHERE p.interest_part > 0
  UNION ALL
  SELECT e.date, 'income',
         COALESCE((SELECT r.scope FROM tenants tn JOIN rooms r ON r.id = tn.room_id WHERE tn.party_id = e.party_id ORDER BY tn.move_in DESC LIMIT 1), 'home'),
         e.amount, 'Rent', 'cash', pa.name, 'party_entries', e.id, e.created_at
    FROM party_entries e JOIN parties pa ON pa.id = e.party_id
   WHERE e.kind = 'got' AND e.is_interest = 0
     AND EXISTS (SELECT 1 FROM tenants tn WHERE tn.party_id = e.party_id);`,
);
