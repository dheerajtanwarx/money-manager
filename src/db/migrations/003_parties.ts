/**
 * Khatabook-style party ledger. Replaces debts/debt_payments with one running ledger per party.
 * Existing debt rows are moved across, then the old tables are emptied (kept for schema history).
 */
export const migration003 = `
CREATE TABLE IF NOT EXISTS party_entries (
  id TEXT PRIMARY KEY NOT NULL,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('gave','got')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  date TEXT NOT NULL,
  note TEXT,
  attachment_uri TEXT,
  is_interest INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pe_party ON party_entries(party_id, date);

ALTER TABLE parties ADD COLUMN kind TEXT NOT NULL DEFAULT 'customer';
ALTER TABLE parties ADD COLUMN interest_rate REAL NOT NULL DEFAULT 0;
ALTER TABLE parties ADD COLUMN interest_period TEXT NOT NULL DEFAULT 'month';
ALTER TABLE parties ADD COLUMN interest_from TEXT;
ALTER TABLE parties ADD COLUMN due_date TEXT;
ALTER TABLE parties ADD COLUMN updated_at TEXT;

UPDATE parties SET kind = 'family' WHERE is_family = 1;
UPDATE parties SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at);

INSERT INTO party_entries (id, party_id, kind, amount, date, note, attachment_uri, is_interest, created_at)
  SELECT id, party_id, CASE direction WHEN 'give' THEN 'gave' ELSE 'got' END, principal, date, note, attachment_uri, 0, date || 'T00:00:00.000Z'
    FROM debts;
INSERT INTO party_entries (id, party_id, kind, amount, date, note, attachment_uri, is_interest, created_at)
  SELECT p.id, d.party_id, CASE d.direction WHEN 'give' THEN 'got' ELSE 'gave' END, p.amount, p.date, p.note, NULL, 0, p.date || 'T00:00:01.000Z'
    FROM debt_payments p JOIN debts d ON d.id = p.debt_id;
DELETE FROM debt_payments;
DELETE FROM debts;

INSERT OR IGNORE INTO settings (key, value) VALUES ('ownerName', '');
`;
