/**
 * Initial schema. Amounts are INTEGER paise; dates are TEXT "YYYY-MM-DD".
 * Statuses that depend on "today" (EMI, rent, debt overdue) are computed in code, not stored.
 */
export const migration001 = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income','expense')),
  scope TEXT CHECK (scope IN ('home','business')),
  is_default INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income','expense')),
  scope TEXT NOT NULL CHECK (scope IN ('home','business')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  date TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id),
  mode TEXT NOT NULL DEFAULT 'cash' CHECK (mode IN ('cash','upi','bank','card')),
  note TEXT,
  attachment_uri TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(date);

CREATE TABLE IF NOT EXISTS workers (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  salary_type TEXT NOT NULL CHECK (salary_type IN ('monthly','daily','per_job')),
  salary_amount INTEGER NOT NULL DEFAULT 0,
  joining_date TEXT NOT NULL,
  leaving_date TEXT,
  scope TEXT NOT NULL DEFAULT 'business' CHECK (scope IN ('home','business')),
  active INTEGER NOT NULL DEFAULT 1,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS worker_payments (
  id TEXT PRIMARY KEY NOT NULL,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('advance','partial','full','bonus','job')),
  mode TEXT NOT NULL DEFAULT 'cash',
  period_month TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_wp_worker ON worker_payments(worker_id, date);

CREATE TABLE IF NOT EXISTS worker_leaves (
  id TEXT PRIMARY KEY NOT NULL,
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  from_date TEXT NOT NULL,   -- date the worker left (worked that day)
  to_date TEXT NOT NULL,     -- date the worker returned (works that day)
  days INTEGER NOT NULL,     -- absent days (auto = to - from - 1, editable)
  deduction_amount INTEGER NOT NULL DEFAULT 0,
  is_manual INTEGER NOT NULL DEFAULT 0,
  remark TEXT
);

CREATE TABLE IF NOT EXISTS worker_month_settlements (
  worker_id TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  month TEXT NOT NULL,
  settled_at TEXT NOT NULL,
  closing_balance INTEGER NOT NULL,
  PRIMARY KEY (worker_id, month)
);

CREATE TABLE IF NOT EXISTS parties (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS debts (
  id TEXT PRIMARY KEY NOT NULL,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('give','take')), -- give = I lent, take = I borrowed
  principal INTEGER NOT NULL CHECK (principal >= 0),
  date TEXT NOT NULL,
  rate REAL NOT NULL DEFAULT 0,
  rate_period TEXT NOT NULL DEFAULT 'month' CHECK (rate_period IN ('month','year')),
  due_date TEXT,
  scope TEXT NOT NULL DEFAULT 'home' CHECK (scope IN ('home','business')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','settled')),
  settled_date TEXT,
  note TEXT,
  attachment_uri TEXT
);

CREATE TABLE IF NOT EXISTS debt_payments (
  id TEXT PRIMARY KEY NOT NULL,
  debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  interest_part INTEGER NOT NULL DEFAULT 0, -- portion of amount that paid interest (counts as income/expense)
  date TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'cash',
  note TEXT
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  date TEXT NOT NULL,
  linked_type TEXT CHECK (linked_type IN ('worker','tenant','loan','party')),
  linked_id TEXT
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  lender TEXT,
  principal INTEGER NOT NULL,
  emi_amount INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  due_day INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  tenure INTEGER NOT NULL CHECK (tenure > 0),
  interest_rate REAL,
  scope TEXT NOT NULL DEFAULT 'home' CHECK (scope IN ('home','business')),
  closed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS emi_installments (
  id TEXT PRIMARY KEY NOT NULL,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  amount INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_emi_due ON emi_installments(due_date);

CREATE TABLE IF NOT EXISTS emi_payments (
  id TEXT PRIMARY KEY NOT NULL,
  installment_id TEXT NOT NULL REFERENCES emi_installments(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  date TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'bank'
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  rent INTEGER NOT NULL DEFAULT 0,
  scope TEXT NOT NULL DEFAULT 'home' CHECK (scope IN ('home','business'))
  -- status (occupied/vacant) is derived from active tenants
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  room_id TEXT REFERENCES rooms(id),
  move_in TEXT NOT NULL,
  move_out TEXT,
  rent INTEGER NOT NULL,
  deposit INTEGER NOT NULL DEFAULT 0,
  id_proof_uri TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS rent_entries (
  id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  due_date TEXT NOT NULL,
  amount INTEGER NOT NULL,
  carried_in INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, period_start)
);

CREATE TABLE IF NOT EXISTS rent_payments (
  id TEXT PRIMARY KEY NOT NULL,
  rent_entry_id TEXT NOT NULL REFERENCES rent_entries(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  date TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'cash'
);

`;
