/**
 * Sync v2 wire format, shared by the apps and the server (docs/architecture.md §3.2).
 * A row is a flat map of column → string | number | null; `row: null` is a deletion (tombstone).
 */
export type Row = Record<string, string | number | null>;

export interface Change {
  /** Table name. */
  t: string;
  /** Row id: the primary key, or "a|b" for a two-column key. */
  id: string;
  /** Hybrid logical clock value of the edit (ms-based, strictly increasing per device). */
  hlc: number;
  /** Device that made the edit; breaks hlc ties. */
  dev: string;
  row: Row | null;
}

export const MAX_PUSH = 500;
export const MAX_PULL = 1000;

export interface PushRequest { schema: number; deviceId: string; changes: Change[] }
/** `rejected`: the server already holds a newer version of these rows (they arrive with the next pull). */
export interface PushResponse { accepted: number; rejected: { t: string; id: string }[]; seq: number }

export interface PulledChange extends Change { seq: number }
export interface PullResponse { changes: PulledChange[]; next: number; more: boolean }

/** `empty`: the account holds no rows (deleted ones don't count). `seq`: last committed change. */
export interface StatusResponse { empty: boolean; seq: number; schema: number }

/** Result of "replace cloud data": every cloud row was deleted at clock value `hlc`, up to change `seq`. */
export interface ResetResponse { hlc: number; seq: number }

/** Error codes of the sync endpoints that clients act on. */
export type SyncErrorCode = 'upgrade_required' | 'server_update_required' | 'invalid_changes' | 'unauthorized';
