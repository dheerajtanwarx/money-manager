import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { MongoBulkWriteError, type AnyBulkWriteOperation, type ObjectId } from 'mongodb';
import type { RecordDoc, Store } from '../db.ts';
import { fail, type Env } from '../http.ts';
import { MIN_CLIENT_SCHEMA } from '../schema.ts';
import { requireAuth } from './requireAuth.ts';
import { MAX_PULL, MAX_PUSH, type Change, type PulledChange, type Row } from '../../../packages/core/src/sync/protocol.ts';
import type { SchemaManifest } from '../../../packages/core/src/sync/schema.ts';

/**
 * Sync v2 (docs/architecture.md §3–4). The server stores rows and orders changes; it never computes
 * balances. Per row, the version with the higher (hlc, dev) wins — the same rule the devices use.
 */

const MAX_ROW_BYTES = 16 * 1024;
/** A device clock more than a week ahead is broken; its edits would win over everything for a week. */
const MAX_CLOCK_AHEAD_MS = 7 * 24 * 3600 * 1000;

const recordId = (a: ObjectId, t: string, id: string) => `${a.toHexString()}:${t}:${id}`;

type Checked = { ok: true; changes: Change[] } | { ok: false; status: 400 | 426 | 503; error: string; detail?: string };

/** Validates a push against the schema; unknown columns are dropped (they may come from a newer app). */
export function checkPush(body: unknown, schema: SchemaManifest, now = Date.now()): Checked & { deviceId?: string; clientSchema?: number } {
  const b = body as { schema?: unknown; deviceId?: unknown; changes?: unknown } | null;
  if (!b || typeof b !== 'object' || !Number.isInteger(b.schema) || typeof b.deviceId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(b.deviceId)
    || !Array.isArray(b.changes) || b.changes.length > MAX_PUSH) return { ok: false, status: 400, error: 'invalid_changes' };
  const clientSchema = b.schema as number;
  if (clientSchema < MIN_CLIENT_SCHEMA) return { ok: false, status: 426, error: 'upgrade_required' };
  // A newer app may have columns this server does not know yet; refusing keeps them queued instead of lost.
  if (clientSchema > schema.version) return { ok: false, status: 503, error: 'server_update_required' };

  const out: Change[] = [];
  for (const raw of b.changes as Partial<Change>[]) {
    const bad = (detail: string): Checked => ({ ok: false, status: 400, error: 'invalid_changes', detail });
    if (!raw || typeof raw !== 'object') return bad('change');
    const table = typeof raw.t === 'string' ? schema.tables[raw.t] : undefined;
    if (!table) return bad(`table ${String(raw.t)}`);
    if (typeof raw.id !== 'string' || !raw.id || raw.id.length > 200) return bad('id');
    if (!Number.isSafeInteger(raw.hlc) || raw.hlc! <= 0 || raw.hlc! > now + MAX_CLOCK_AHEAD_MS) return bad('hlc');
    if (typeof raw.dev !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(raw.dev)) return bad('dev');
    let row: Row | null = null;
    if (raw.row !== null) {
      if (!raw.row || typeof raw.row !== 'object' || Array.isArray(raw.row)) return bad('row');
      row = {};
      for (const [k, v] of Object.entries(raw.row)) {
        if (!table.columns.includes(k)) continue;
        if (!(v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)))) return bad(`value ${k}`);
        row[k] = v;
      }
      if (table.pk.some((k) => row![k] === null || row![k] === undefined)) return bad('primary key');
      if (table.pk.map((k) => String(row![k])).join('|') !== raw.id) return bad('id does not match row');
      if (JSON.stringify(row).length > MAX_ROW_BYTES) return bad('row too large');
    }
    out.push({ t: raw.t!, id: raw.id, hlc: raw.hlc!, dev: raw.dev, row });
  }
  return { ok: true, changes: out, deviceId: b.deviceId, clientSchema };
}

/** Reserves `n` consecutive change numbers for an account; returns the first. */
async function reserveSeq(store: Store, a: ObjectId, n: number): Promise<number> {
  const acc = await store.accounts.findOneAndUpdate({ _id: a }, { $inc: { seqNext: n } }, { returnDocument: 'after', projection: { seqNext: 1 } });
  if (!acc) throw new Error('account vanished');
  return (acc.seqNext ?? n) - n + 1;
}

/**
 * Writes each change only if it is newer than what is stored (conditional upsert). An older version
 * matches no document, the upsert then collides on _id, and that change is reported as rejected.
 */
async function writeChanges(store: Store, a: ObjectId, changes: readonly Change[]): Promise<{ t: string; id: string }[]> {
  if (!changes.length) return [];
  const first = await reserveSeq(store, a, changes.length);
  const at = new Date();
  const ops: AnyBulkWriteOperation<RecordDoc>[] = changes.map((ch, i) => {
    const base = { a, t: ch.t, id: ch.id, hlc: ch.hlc, dev: ch.dev, seq: first + i, at, del: !ch.row };
    const set: Record<string, unknown> = { ...base };
    // Column by column, so columns only a newer app knows survive an edit from an older app.
    if (ch.row) for (const [k, v] of Object.entries(ch.row)) set[`d.${k}`] = v;
    return {
      updateOne: {
        filter: { _id: recordId(a, ch.t, ch.id), $or: [{ hlc: { $lt: ch.hlc } }, { hlc: ch.hlc, dev: { $lt: ch.dev } }] },
        update: ch.row ? { $set: set } : { $set: set, $unset: { d: '' } },
        upsert: true,
      },
    };
  });
  const rejected: { t: string; id: string }[] = [];
  try {
    await store.records.bulkWrite(ops, { ordered: false });
  } catch (e) {
    if (!(e instanceof MongoBulkWriteError)) throw e;
    const errors = Array.isArray(e.writeErrors) ? e.writeErrors : [e.writeErrors];
    for (const we of errors) {
      if (we.code !== 11000) throw e;
      const ch = changes[we.index]!;
      rejected.push({ t: ch.t, id: ch.id });
    }
  }
  await store.accounts.updateOne({ _id: a }, { $max: { seq: first + changes.length - 1 } });
  return rejected;
}

export function syncRoutes(schema: SchemaManifest): Hono<Env> {
  const r = new Hono<Env>();
  r.use('*', requireAuth);
  r.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });

  r.post('/push', bodyLimit({ maxSize: 5 * 1024 * 1024, onError: (c) => c.json({ error: 'too_large' }, 413) }), async (c) => {
    const { store, mutex } = c.get('deps');
    const a = c.get('accountId');
    let raw: unknown;
    try { raw = await c.req.json(); } catch { return fail(c, 400, 'invalid_json'); }
    const checked = checkPush(raw, schema);
    if (!checked.ok) return c.json({ error: checked.error, ...(checked.detail ? { detail: checked.detail } : {}) }, checked.status);
    const result = await mutex.run(a.toHexString(), async () => {
      const rejected = await writeChanges(store, a, checked.changes);
      const acc = await store.accounts.findOneAndUpdate({ _id: a }, { $max: { syncSchema: checked.clientSchema! } }, { returnDocument: 'after', projection: { seq: 1 } });
      return { accepted: checked.changes.length - rejected.length, rejected, seq: acc?.seq ?? 0 };
    });
    return c.json(result);
  });

  /** Changes after `since`, oldest first. Only committed ones: a reader never skips a number still being written. */
  r.get('/pull', async (c) => {
    const { store } = c.get('deps');
    const a = c.get('accountId');
    const since = Number(c.req.query('since') ?? '0');
    const limit = Math.min(MAX_PULL, Math.max(1, Number(c.req.query('limit') ?? MAX_PULL)));
    if (!Number.isSafeInteger(since) || since < 0 || !Number.isInteger(limit)) return fail(c, 400, 'invalid_request');
    const acc = await store.accounts.findOne({ _id: a }, { projection: { seq: 1 } });
    const committed = acc?.seq ?? 0;
    const docs = await store.records.find({ a, seq: { $gt: since, $lte: committed } }).sort({ seq: 1 }).limit(limit + 1).toArray();
    const more = docs.length > limit;
    const page = docs.slice(0, limit);
    const changes: PulledChange[] = page.map((d) => ({ t: d.t, id: d.id, hlc: d.hlc, dev: d.dev, seq: d.seq, row: d.del ? null : (d.d ?? {}) }));
    return c.json({ changes, next: page.length ? page[page.length - 1]!.seq : since, more });
  });

  r.get('/status', async (c) => {
    const { store } = c.get('deps');
    const a = c.get('accountId');
    const [acc, any] = await Promise.all([
      store.accounts.findOne({ _id: a }, { projection: { seq: 1, syncSchema: 1 } }),
      store.records.findOne({ a, del: false }, { projection: { _id: 1 } }),
    ]);
    return c.json({ empty: !any, seq: acc?.seq ?? 0, schema: acc?.syncSchema ?? 0 });
  });

  /**
   * "Replace account data": marks every row deleted, at a clock value later than anything stored, so
   * every device deletes them on its next pull. The calling device then uploads its own data.
   */
  r.post('/reset', async (c) => {
    const { store, mutex } = c.get('deps');
    const a = c.get('accountId');
    const res = await mutex.run(a.toHexString(), async () => {
      const newest = await store.records.find({ a }).sort({ hlc: -1 }).limit(1).project<{ hlc: number }>({ hlc: 1 }).toArray();
      const hlc = Math.max(Date.now(), (newest[0]?.hlc ?? 0) + 1);
      const ids = await store.records.find({ a, del: false }).project<{ _id: string }>({ _id: 1 }).toArray();
      for (let i = 0; i < ids.length; i += 500) {
        const part = ids.slice(i, i + 500);
        const first = await reserveSeq(store, a, part.length);
        const at = new Date();
        await store.records.bulkWrite(part.map((d, j) => ({
          updateOne: { filter: { _id: d._id }, update: { $set: { del: true, hlc, dev: 'reset', seq: first + j, at }, $unset: { d: '' } } },
        })), { ordered: false });
        await store.accounts.updateOne({ _id: a }, { $max: { seq: first + part.length - 1 } });
      }
      const acc = await store.accounts.findOne({ _id: a }, { projection: { seq: 1 } });
      return { hlc, seq: acc?.seq ?? 0 };
    });
    return c.json(res);
  });

  return r;
}
