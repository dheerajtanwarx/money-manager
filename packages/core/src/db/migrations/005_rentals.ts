import { LEDGER_VIEW_V2 } from './ledgerView.ts';

/** Tenants get a khata (party). Rent charges are khata entries tagged with their rent period. */
export const migration005 = `
ALTER TABLE tenants ADD COLUMN party_id TEXT REFERENCES parties(id);
ALTER TABLE tenants ADD COLUMN note TEXT;
ALTER TABLE party_entries ADD COLUMN source TEXT;
ALTER TABLE rent_entries ADD COLUMN prorated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE party_entries ADD COLUMN source_id TEXT;
CREATE INDEX IF NOT EXISTS idx_pe_source ON party_entries(source, source_id);
CREATE INDEX IF NOT EXISTS idx_tenant_party ON tenants(party_id);
` + LEDGER_VIEW_V2;
