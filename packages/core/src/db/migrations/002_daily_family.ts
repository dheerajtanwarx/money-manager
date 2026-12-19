/** Daily Book, Rajasthan Kulfi Bhandar categories and Family money. */
export const migration002 = `
ALTER TABLE transactions ADD COLUMN party_id TEXT REFERENCES parties(id);
ALTER TABLE parties ADD COLUMN relation TEXT;
ALTER TABLE parties ADD COLUMN is_family INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_tx_party ON transactions(party_id);
`;

export const migration002Categories = [
  { name: 'Kulfi Sale', type: 'income', scope: 'business' },
  { name: 'Family', type: 'income', scope: 'home' },
  { name: 'Milk', type: 'expense', scope: 'business' },
  { name: 'Sugar', type: 'expense', scope: 'business' },
  { name: 'Packaging', type: 'expense', scope: 'business' },
] as const;

export const migration002Settings: Record<string, string> = {
  businessName: 'Rajasthan Kulfi Bhandar',
  openingBalance: '0',
};
