import { getDb } from '../../db/adapter.ts';
import type { Party, PartyEntry, RentEntry, Room, Scope, Tenant } from '../../db/types.ts';
import { formatDate, todayISO, type ISODate } from '../../lib/date.ts';
import type { Paise } from '../../lib/money.ts';
import { newId } from '../../lib/id.ts';
import { t } from '../../i18n/index.ts';
import { addEntry, addParty } from '../parties/repo.ts';
import { partyBalance } from '../parties/logic.ts';
import { allocateFifo, collectionSummary, moveOutSettlement, rentPeriods, type ChargeState, type MonthSummary, type MoveOutResult } from './logic.ts';

/* ---------- rooms ---------- */

export interface RoomRow extends Room { tenant_id: string | null; tenant_name: string | null }

export async function listRooms(): Promise<RoomRow[]> {
  const db = await getDb();
  return db.getAllAsync<RoomRow>(
    `SELECT r.*, t.id AS tenant_id, t.name AS tenant_name FROM rooms r
       LEFT JOIN tenants t ON t.room_id = r.id AND t.active = 1
      ORDER BY r.name COLLATE NOCASE`);
}

export async function getRoom(id: string): Promise<Room | null> {
  const db = await getDb();
  return db.getFirstAsync<Room>('SELECT * FROM rooms WHERE id = ?', id);
}

export async function saveRoom(input: { name: string; rent: Paise; scope: Scope }, id?: string): Promise<string> {
  const db = await getDb();
  const rid = id ?? newId();
  if (id) await db.runAsync('UPDATE rooms SET name = ?, rent = ?, scope = ? WHERE id = ?', input.name.trim(), input.rent, input.scope, id);
  else await db.runAsync('INSERT INTO rooms (id, name, rent, scope) VALUES (?, ?, ?, ?)', rid, input.name.trim(), input.rent, input.scope);
  return rid;
}

/** Returns false (and deletes nothing) if any tenant, past or present, used the room. */
export async function deleteRoom(id: string): Promise<boolean> {
  const db = await getDb();
  const used = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM tenants WHERE room_id = ?', id);
  if ((used?.n ?? 0) > 0) return false;
  await db.runAsync('DELETE FROM rooms WHERE id = ?', id);
  return true;
}

/* ---------- tenants ---------- */

export interface TenantInput {
  name: string; phone: string | null; room_id: string | null; move_in: ISODate; rent: Paise; deposit: Paise;
  id_proof_uri: string | null; note: string | null;
}

export async function getTenant(id: string): Promise<Tenant | null> {
  const db = await getDb();
  return db.getFirstAsync<Tenant>('SELECT * FROM tenants WHERE id = ?', id);
}

export async function listTenants(): Promise<(Tenant & { room_name: string | null })[]> {
  const db = await getDb();
  return db.getAllAsync('SELECT t.*, r.name AS room_name FROM tenants t LEFT JOIN rooms r ON r.id = t.room_id ORDER BY t.active DESC, t.name COLLATE NOCASE');
}

/**
 * Creates/updates a tenant. A new tenant gets a customer khata named "Name (Room)",
 * or is linked to an existing khata (`existingPartyId`) so old Khatabook-style balances continue.
 */
export async function saveTenant(input: TenantInput, id?: string, existingPartyId?: string | null): Promise<string> {
  const db = await getDb();
  const tid = id ?? newId();
  if (id) {
    await db.runAsync('UPDATE tenants SET name = ?, phone = ?, room_id = ?, move_in = ?, rent = ?, deposit = ?, id_proof_uri = ?, note = ? WHERE id = ?',
      input.name.trim(), input.phone, input.room_id, input.move_in, input.rent, input.deposit, input.id_proof_uri, input.note, id);
    const tn = await getTenant(id);
    if (tn?.party_id) await db.runAsync('UPDATE parties SET phone = COALESCE(?, phone) WHERE id = ?', input.phone, tn.party_id);
  } else {
    let partyId = existingPartyId ?? null;
    if (!partyId) {
      const room = input.room_id ? await getRoom(input.room_id) : null;
      partyId = await addParty({ name: room ? `${input.name.trim()} (${room.name})` : input.name.trim(), phone: input.phone, kind: 'customer' });
    }
    await db.runAsync(
      'INSERT INTO tenants (id, name, phone, room_id, move_in, rent, deposit, id_proof_uri, note, party_id, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
      tid, input.name.trim(), input.phone, input.room_id, input.move_in, input.rent, input.deposit, input.id_proof_uri, input.note, partyId);
  }
  await syncTenantCharges(tid);
  return tid;
}

export async function deleteTenant(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM party_entries WHERE source = 'rent' AND source_id IN (SELECT id FROM rent_entries WHERE tenant_id = ?)", id);
    await db.runAsync("DELETE FROM notes WHERE linked_type = 'tenant' AND linked_id = ?", id);
    await db.runAsync('DELETE FROM tenants WHERE id = ?', id); // rent_entries cascade
  });
}

/* ---------- rent charges -> khata ---------- */

function rentNote(start: ISODate, end: ISODate): string {
  return t('rent.chargeNote', { from: formatDate(start), to: formatDate(end) });
}

/**
 * Makes sure every started rent period has a rent_entries row and a matching "You gave" entry in the
 * tenant's khata. Amounts of existing periods are kept (so a later rent change does not rewrite the
 * past), except a period that becomes / stops being pro-rated by a move-out.
 */
/**
 * Ids of generated rent rows are derived from tenant and period, so every device that generates the same
 * period (each one runs this at startup) writes the same row instead of a duplicate (sync, docs/architecture.md §3.5).
 */
export const rentEntryId = (tenantId: string, periodStart: ISODate) => `re_${tenantId}_${periodStart}`;
export const rentChargeId = (rentEntryId: string) => `rc_${rentEntryId}`;

export async function syncTenantCharges(tenantId: string, today: ISODate = todayISO()): Promise<void> {
  const db = await getDb();
  const tn = await getTenant(tenantId);
  if (!tn || !tn.party_id) return;
  const periods = rentPeriods(tn.move_in, tn.move_out, tn.rent, today);
  const existing = await db.getAllAsync<RentEntry>('SELECT * FROM rent_entries WHERE tenant_id = ?', tenantId);
  await db.withTransactionAsync(async () => {
    for (const p of periods) {
      const ex = existing.find((e) => e.period_start === p.start);
      let entryId: string;
      let amount: Paise;
      if (!ex) {
        entryId = rentEntryId(tenantId, p.start);
        amount = p.amount;
        // DO NOTHING: another device may already have created the same period (same id).
        await db.runAsync('INSERT INTO rent_entries (id, tenant_id, period_start, period_end, due_date, amount, prorated) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
          entryId, tenantId, p.start, p.end, p.due, amount, p.prorated ? 1 : 0);
      } else {
        entryId = ex.id;
        amount = p.prorated || ex.prorated ? p.amount : ex.amount;
        if (amount !== ex.amount || p.end !== ex.period_end || (p.prorated ? 1 : 0) !== ex.prorated) {
          await db.runAsync('UPDATE rent_entries SET amount = ?, period_end = ?, prorated = ? WHERE id = ?', amount, p.end, p.prorated ? 1 : 0, entryId);
        }
      }
      const pe = await db.getFirstAsync<{ id: string; amount: number }>("SELECT id, amount FROM party_entries WHERE source = 'rent' AND source_id = ?", entryId);
      if (!pe) {
        await db.runAsync(
          `INSERT INTO party_entries (id, party_id, kind, amount, date, note, is_interest, created_at, source, source_id) VALUES (?, ?, 'gave', ?, ?, ?, 0, ?, 'rent', ?) ON CONFLICT DO NOTHING`,
          rentChargeId(entryId), tn.party_id, amount, p.due, rentNote(p.start, p.end), `${p.due}T00:00:00.000Z`, entryId);
      } else if (pe.amount !== amount) {
        await db.runAsync('UPDATE party_entries SET amount = ?, note = ? WHERE id = ?', amount, rentNote(p.start, p.end), pe.id);
      }
    }
    // Periods that no longer exist (move-in moved later, or move-out earlier) are removed with their charge.
    for (const ex of existing) {
      if (periods.some((p) => p.start === ex.period_start)) continue;
      await db.runAsync("DELETE FROM party_entries WHERE source = 'rent' AND source_id = ?", ex.id);
      await db.runAsync('DELETE FROM rent_entries WHERE id = ?', ex.id);
    }
  });
}

export async function syncAllTenants(today?: ISODate): Promise<void> {
  const db = await getDb();
  const ids = await db.getAllAsync<{ id: string }>('SELECT id FROM tenants');
  for (const { id } of ids) await syncTenantCharges(id, today);
}

/* ---------- status ---------- */

export interface RentChargeState extends ChargeState { rent_entry_id: string; period_end: ISODate; prorated: boolean }

export interface TenantDetail {
  tenant: Tenant; room: Room | null; party: Party | null;
  /** Rent periods with FIFO-allocated payments, newest first. */
  charges: RentChargeState[];
  /** Whole khata balance (rent and anything else). > 0 = tenant owes. */
  balance: Paise;
}

export async function tenantDetail(id: string, today: ISODate, overdueAfterDays: number): Promise<TenantDetail | null> {
  const db = await getDb();
  const tenant = await getTenant(id);
  if (!tenant) return null;
  const [room, party, entries, rentRows] = await Promise.all([
    tenant.room_id ? getRoom(tenant.room_id) : Promise.resolve(null),
    tenant.party_id ? db.getFirstAsync<Party>('SELECT * FROM parties WHERE id = ?', tenant.party_id) : Promise.resolve(null),
    tenant.party_id ? db.getAllAsync<PartyEntry>('SELECT * FROM party_entries WHERE party_id = ?', tenant.party_id) : Promise.resolve([] as PartyEntry[]),
    db.getAllAsync<RentEntry>('SELECT * FROM rent_entries WHERE tenant_id = ?', id),
  ]);
  const received = entries.filter((e) => e.kind === 'got').reduce((s, e) => s + e.amount, 0);
  // Every "gave" in the khata is a charge; payments clear the oldest first.
  const states = allocateFifo(entries.filter((e) => e.kind === 'gave').map((e) => ({ id: e.id, date: e.date, amount: e.amount })), received, today, overdueAfterDays);
  const charges: RentChargeState[] = [];
  for (const e of entries) {
    if (e.source !== 'rent' || !e.source_id) continue;
    const st = states.find((s) => s.id === e.id);
    const re = rentRows.find((r) => r.id === e.source_id);
    if (st && re) charges.push({ ...st, rent_entry_id: re.id, period_end: re.period_end, prorated: !!re.prorated });
  }
  charges.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { tenant, room, party, charges, balance: partyBalance(entries) };
}

export async function allTenantDetails(today: ISODate, overdueAfterDays: number): Promise<TenantDetail[]> {
  const db = await getDb();
  const ids = await db.getAllAsync<{ id: string }>('SELECT id FROM tenants ORDER BY active DESC, name COLLATE NOCASE');
  const out: TenantDetail[] = [];
  for (const { id } of ids) {
    const d = await tenantDetail(id, today, overdueAfterDays);
    if (d) out.push(d);
  }
  return out;
}

export function monthCollection(details: readonly TenantDetail[], from: ISODate, to: ISODate): MonthSummary {
  return details.reduce<MonthSummary>((acc, d) => {
    const s = collectionSummary(d.charges, from, to);
    return { expected: acc.expected + s.expected, collected: acc.collected + s.collected, pending: acc.pending + s.pending };
  }, { expected: 0, collected: 0, pending: 0 });
}

/** For the dashboard: tenants with rent due or overdue, and the total. */
export async function rentDueSummary(today: ISODate, overdueAfterDays: number): Promise<{ count: number; amount: Paise }> {
  const details = await allTenantDetails(today, overdueAfterDays);
  let count = 0;
  let amount = 0;
  for (const d of details) {
    const open = d.charges.filter((c) => c.status === 'due' || c.status === 'partial' || c.status === 'overdue');
    if (open.length) { count++; amount += open.reduce((s, c) => s + c.balance, 0); }
  }
  return { count, amount };
}

/* ---------- move-out ---------- */

export async function moveOut(tenantId: string, date: ISODate, useDeposit: boolean): Promise<MoveOutResult> {
  const db = await getDb();
  await db.runAsync('UPDATE tenants SET move_out = ?, active = 0 WHERE id = ?', date, tenantId);
  await syncTenantCharges(tenantId, date > todayISO() ? date : undefined);
  const tn = await getTenant(tenantId);
  if (!tn?.party_id) return moveOutSettlement(0, tn?.deposit ?? 0, useDeposit);
  const entries = await db.getAllAsync<PartyEntry>('SELECT * FROM party_entries WHERE party_id = ?', tn.party_id);
  const result = moveOutSettlement(partyBalance(entries), tn.deposit, useDeposit);
  if (result.adjusted > 0) {
    await addEntry({ party_id: tn.party_id, kind: 'got', amount: result.adjusted, date, note: t('rent.depositAdjusted'), attachment_uri: null });
  }
  return result;
}

/** Undo a move-out (e.g. entered by mistake): the tenant becomes active again and charges are rebuilt. */
export async function undoMoveOut(tenantId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE tenants SET move_out = NULL, active = 1 WHERE id = ?', tenantId);
  await syncTenantCharges(tenantId);
}

export async function pendingDuesFor(tenantId: string, moveOutDate: ISODate): Promise<{ dues: Paise; deposit: Paise }> {
  const db = await getDb();
  const tn = await getTenant(tenantId);
  if (!tn?.party_id) return { dues: 0, deposit: tn?.deposit ?? 0 };
  const entries = await db.getAllAsync<PartyEntry>('SELECT * FROM party_entries WHERE party_id = ?', tn.party_id);
  // Recompute the last period as if moving out on that date, without saving.
  const periods = rentPeriods(tn.move_in, moveOutDate, tn.rent, moveOutDate);
  const rents = await db.getAllAsync<RentEntry>('SELECT * FROM rent_entries WHERE tenant_id = ?', tenantId);
  let delta = 0;
  for (const r of rents) {
    const p = periods.find((x) => x.start === r.period_start);
    delta += (p ? p.amount : 0) - r.amount;
  }
  for (const p of periods) if (!rents.some((r) => r.period_start === p.start)) delta += p.amount;
  return { dues: Math.max(0, partyBalance(entries) + delta), deposit: tn.deposit };
}
