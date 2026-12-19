import { getDb } from '../../db/adapter.ts';
import { addDays, addMonthsKey, clampedDate, monthKey, type ISODate } from '../../lib/date.ts';
import { buildSchedule } from '../emi/logic.ts';
import { syncTenantCharges } from '../rentals/repo.ts';

/**
 * Sample data for trying the app. Every row created here has an id starting with "demo_",
 * so it can be removed later without touching the user's own entries.
 */
export const DEMO_PREFIX = 'demo_';

const NAMES = {
  raju: 'Raju', mohan: 'Mohan', supplier: 'Shree Dairy', friend: 'Vikram', brother: 'Bhai', tenant: 'Ramesh', room: 'Room 101',
  loan: 'Bike loan', lender: 'HDFC Bank', note1: 'Order 20 kg sugar on Monday', note2: 'Room 101 tap needs repair',
};

/** Small deterministic random so the demo looks the same every time. */
function rng(seed: number) {
  let s = seed;
  return (min: number, max: number) => { s = (s * 1103515245 + 12345) % 2147483648; return min + (s % (max - min + 1)); };
}

export async function hasDemoData(): Promise<boolean> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM transactions WHERE id LIKE 'demo\\_%' ESCAPE '\\'");
  return (r?.n ?? 0) > 0;
}

export async function seedDemo(today: ISODate): Promise<void> {
  const db = await getDb();
  if (await hasDemoData()) return;
  const rand = rng(42);
  const cat = async (name: string, type: 'income' | 'expense') =>
    (await db.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE name = ? AND type = ? ORDER BY is_default DESC LIMIT 1', name, type))?.id ?? null;
  const [sale, milk, sugar, packaging, groceries, electricity, family] = await Promise.all([
    cat('Kulfi Sale', 'income'), cat('Milk', 'expense'), cat('Sugar', 'expense'), cat('Packaging', 'expense'),
    cat('Groceries', 'expense'), cat('Electricity', 'expense'), cat('Family', 'income'),
  ]);
  const now = new Date().toISOString();
  const thisMonth = monthKey(today);
  let n = 0;
  const id = (k: string) => `${DEMO_PREFIX}${k}_${++n}`;

  await db.withTransactionAsync(async () => {
    const tx = (type: 'income' | 'expense', scope: 'home' | 'business', rupees: number, date: ISODate, category: string | null, mode: string, note: string | null, party: string | null = null) =>
      db.runAsync('INSERT INTO transactions (id, type, scope, amount, date, category_id, mode, note, party_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id('tx'), type, scope, rupees * 100, date, category, mode, note, party);

    // 90 days of kulfi business and home spending
    for (let i = 89; i >= 0; i--) {
      const date = addDays(today, -i);
      await tx('income', 'business', rand(15, 40) * 100, date, sale, rand(0, 2) ? 'cash' : 'upi', null);
      await tx('expense', 'business', rand(8, 12) * 100, date, milk, 'cash', null);
      if (i % 5 === 0) await tx('expense', 'business', rand(6, 9) * 100, date, sugar, 'cash', null);
      if (i % 10 === 0) await tx('expense', 'business', rand(3, 6) * 100, date, packaging, 'upi', null);
      if (i % 7 === 3) await tx('expense', 'home', rand(12, 25) * 100, date, groceries, 'upi', null);
      if (date.endsWith('-10')) await tx('expense', 'home', rand(9, 16) * 100, date, electricity, 'upi', null);
    }

    // Parties: a supplier, a friend with udhaar at 2%/month, and family
    const supplier = `${DEMO_PREFIX}party_supplier`;
    const friend = `${DEMO_PREFIX}party_friend`;
    const brother = `${DEMO_PREFIX}party_brother`;
    const party = (pid: string, name: string, kind: string, extra: { relation?: string; isFamily?: boolean; rate?: number; from?: ISODate } = {}) =>
      db.runAsync('INSERT INTO parties (id, name, phone, kind, relation, is_family, interest_rate, interest_period, interest_from, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        pid, name, null, kind, extra.relation ?? null, extra.isFamily ? 1 : 0, extra.rate ?? 0, 'month', extra.from ?? null, now);
    const entry = (pid: string, kind: 'gave' | 'got', rupees: number, date: ISODate, note: string | null) =>
      db.runAsync('INSERT INTO party_entries (id, party_id, kind, amount, date, note, is_interest, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
        id('pe'), pid, kind, rupees * 100, date, note, `${date}T12:00:00.000Z`);
    await party(supplier, NAMES.supplier, 'supplier');
    await entry(supplier, 'got', 18000, addDays(today, -40), null);
    await entry(supplier, 'gave', 15000, addDays(today, -20), null);
    await entry(supplier, 'got', 9000, addDays(today, -6), null);
    await party(friend, NAMES.friend, 'customer', { rate: 2, from: addDays(today, -75) });
    await entry(friend, 'gave', 20000, addDays(today, -75), null);
    await entry(friend, 'got', 5000, addDays(today, -15), null);
    await party(brother, NAMES.brother, 'family', { relation: 'brother', isFamily: true });
    await tx('income', 'home', 5000, addDays(today, -50), family, 'upi', null, brother);
    await tx('income', 'home', 3000, addDays(today, -18), family, 'upi', null, brother);

    // Staff: Raju (monthly, took 6 days leave last month) and Mohan (daily wage)
    const raju = `${DEMO_PREFIX}worker_raju`;
    const mohan = `${DEMO_PREFIX}worker_mohan`;
    const joined = clampedDate(addMonthsKey(thisMonth, -4), 1);
    await db.runAsync("INSERT INTO workers (id, name, salary_type, salary_amount, joining_date, scope, active) VALUES (?, ?, 'monthly', 900000, ?, 'business', 1)", raju, NAMES.raju, joined);
    await db.runAsync("INSERT INTO workers (id, name, salary_type, salary_amount, joining_date, scope, active) VALUES (?, ?, 'daily', 40000, ?, 'business', 1)", mohan, NAMES.mohan, clampedDate(addMonthsKey(thisMonth, -1), 1));
    for (let m = -4; m <= -1; m++) {
      const month = addMonthsKey(thisMonth, m);
      await db.runAsync("INSERT INTO worker_payments (id, worker_id, amount, date, kind, mode, period_month) VALUES (?, ?, ?, ?, 'full', 'cash', ?)",
        id('wp'), raju, m === -1 ? 700000 : 900000, clampedDate(addMonthsKey(month, 1), 1), month);
    }
    await db.runAsync("INSERT INTO worker_payments (id, worker_id, amount, date, kind, mode, period_month) VALUES (?, ?, 200000, ?, 'advance', 'upi', ?)", id('wp'), raju, addDays(today, -1), thisMonth);
    const lm = addMonthsKey(thisMonth, -1);
    await db.runAsync('INSERT INTO worker_leaves (id, worker_id, from_date, to_date, days, deduction_amount, is_manual) VALUES (?, ?, ?, ?, 6, 0, 0)',
      id('wl'), raju, clampedDate(lm, 5), clampedDate(lm, 12));
    await db.runAsync("INSERT INTO worker_payments (id, worker_id, amount, date, kind, mode, period_month) VALUES (?, ?, 600000, ?, 'partial', 'cash', ?)", id('wp'), mohan, clampedDate(thisMonth, 1), lm);

    // Bike loan: 24 EMIs of ₹3,000 on the 5th; all past ones paid except the latest
    const loan = `${DEMO_PREFIX}loan_bike`;
    const start = clampedDate(addMonthsKey(thisMonth, -5), 5);
    await db.runAsync("INSERT INTO loans (id, name, lender, principal, emi_amount, start_date, due_day, tenure, interest_rate, scope, remind) VALUES (?, ?, ?, 6000000, 300000, ?, 5, 24, 10.5, 'home', 0)",
      loan, NAMES.loan, NAMES.lender, start);
    const schedule = buildSchedule({ emi_amount: 300000, start_date: start, due_day: 5, tenure: 24 });
    const past = schedule.filter((s) => s.due_date <= today);
    for (const s of schedule) {
      const iid = `${DEMO_PREFIX}inst_${s.seq}`;
      await db.runAsync('INSERT INTO emi_installments (id, loan_id, seq, due_date, amount) VALUES (?, ?, ?, ?, ?)', iid, loan, s.seq, s.due_date, s.amount);
      if (past.length > 1 && s.seq < past[past.length - 1]!.seq) {
        await db.runAsync("INSERT INTO emi_payments (id, installment_id, amount, date, mode) VALUES (?, ?, ?, ?, 'bank')", id('ep'), iid, s.amount, s.due_date);
      }
    }

    // Room 101 with a tenant (rent ₹2,500, in their own khata)
    const room = `${DEMO_PREFIX}room_101`;
    const tenantParty = `${DEMO_PREFIX}party_tenant`;
    const tenant = `${DEMO_PREFIX}tenant_ramesh`;
    await db.runAsync("INSERT INTO rooms (id, name, rent, scope) VALUES (?, ?, 250000, 'home')", room, NAMES.room);
    await party(tenantParty, `${NAMES.tenant} (${NAMES.room})`, 'customer');
    await db.runAsync('INSERT INTO tenants (id, name, room_id, move_in, rent, deposit, party_id, active) VALUES (?, ?, ?, ?, 250000, 500000, ?, 1)',
      tenant, NAMES.tenant, room, addDays(today, -80), tenantParty);
    await entry(tenantParty, 'got', 2500, addDays(today, -78), null);
    await entry(tenantParty, 'got', 2500, addDays(today, -48), null);
    await entry(tenantParty, 'got', 1500, addDays(today, -17), null);

    await db.runAsync('INSERT INTO notes (id, title, body, date, linked_type, linked_id) VALUES (?, ?, NULL, ?, NULL, NULL)', id('note'), NAMES.note1, today);
    await db.runAsync("INSERT INTO notes (id, title, body, date, linked_type, linked_id) VALUES (?, ?, NULL, ?, 'tenant', ?)", id('note'), NAMES.note2, addDays(today, -3), tenant);
  });
  await syncTenantCharges(`${DEMO_PREFIX}tenant_ramesh`, today);
}

/** Removes every demo row and anything attached to demo people (entries, rent months, EMIs). */
export async function clearDemo(): Promise<void> {
  const db = await getDb();
  const like = "LIKE 'demo\\_%' ESCAPE '\\'";
  await db.withTransactionAsync(async () => {
    await db.runAsync(`DELETE FROM notes WHERE id ${like} OR linked_id ${like}`);
    await db.runAsync(`DELETE FROM party_entries WHERE id ${like} OR party_id ${like}`);
    await db.runAsync(`DELETE FROM rent_entries WHERE tenant_id ${like}`);
    await db.runAsync(`DELETE FROM tenants WHERE id ${like}`);
    await db.runAsync(`DELETE FROM rooms WHERE id ${like} AND id NOT IN (SELECT room_id FROM tenants WHERE room_id IS NOT NULL)`);
    await db.runAsync(`DELETE FROM emi_payments WHERE id ${like} OR installment_id IN (SELECT id FROM emi_installments WHERE loan_id ${like})`);
    await db.runAsync(`DELETE FROM emi_installments WHERE loan_id ${like}`);
    await db.runAsync(`DELETE FROM loans WHERE id ${like}`);
    for (const t of ['worker_payments', 'worker_leaves', 'worker_month_settlements']) await db.runAsync(`DELETE FROM ${t} WHERE worker_id ${like}`);
    await db.runAsync(`DELETE FROM workers WHERE id ${like}`);
    await db.runAsync(`DELETE FROM transactions WHERE id ${like} OR party_id ${like}`);
    await db.runAsync(`DELETE FROM parties WHERE id ${like}`);
  });
}
