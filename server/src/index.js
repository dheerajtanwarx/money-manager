import { createHash } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { serve } from '@hono/node-server';
import { MongoClient } from 'mongodb';

const { MONGODB_URI, MONGODB_DB = 'money_manager', PORT = '4000' } = process.env;
if (!MONGODB_URI) {
  console.error('MONGODB_URI is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

/** MongoDB documents are capped at 16 MB; one request carries at most a few hundred rows. */
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_CHANGES = 1000;

const client = new MongoClient(MONGODB_URI);
await client.connect();
const db = client.db(MONGODB_DB);

/**
 * Live mirror of each phone's SQLite data: one collection per app table (transactions, parties, …),
 * one document per row: { _id: "<owner>:<row id>", owner, ...columns, _syncedAt }.
 * `_devices` holds one document per phone (schema version, last seen).
 */
const devices = db.collection('_devices');
const indexed = new Set();
async function table(name) {
  const col = db.collection(name);
  if (!indexed.has(name)) { await col.createIndex({ owner: 1 }); indexed.add(name); }
  return col;
}
async function dataCollections() {
  return (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter(isTableName);
}

/**
 * The phone's sync key is a random 32-byte secret (64 hex chars). Only its SHA-256 is stored,
 * so a database leak does not reveal keys, and a key can only reach its own data.
 */
function ownerOf(c) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(c.req.header('authorization') ?? '');
  return m ? createHash('sha256').update(m[1]).digest('hex') : null;
}

const NAME = /^[a-z][a-z_]*$/;
const RESERVED = new Set(['owner', '_id', '_syncedAt']);
const isTableName = (n) => typeof n === 'string' && NAME.test(n);

function isRow(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return false;
  return Object.entries(r).every(([k, v]) => NAME.test(k) && !RESERVED.has(k) && (v === null || typeof v === 'string' || typeof v === 'number'));
}

/** Body: { schema, changes: [{ t: table, id: row id, row: {...} | null }] }. row null = deleted. */
function parseChanges(b) {
  if (!b || typeof b !== 'object' || typeof b.schema !== 'number' || !Array.isArray(b.changes) || b.changes.length > MAX_CHANGES) return null;
  for (const ch of b.changes) {
    if (!ch || !isTableName(ch.t) || typeof ch.id !== 'string' || !ch.id || ch.id.length > 200) return null;
    if (ch.row !== null && !isRow(ch.row)) return null;
  }
  return b;
}

const app = new Hono();

app.get('/health', (c) => c.text('ok'));

app.use('/v1/*', async (c, next) => {
  const owner = ownerOf(c);
  if (!owner) return c.json({ error: 'unauthorized' }, 401);
  c.set('owner', owner);
  await next();
});

app.post('/v1/changes',
  bodyLimit({ maxSize: MAX_BYTES, onError: (c) => c.json({ error: 'too_large' }, 413) }),
  async (c) => {
    const owner = c.get('owner');
    let body;
    try { body = parseChanges(await c.req.json()); } catch { body = null; }
    if (!body) return c.json({ error: 'invalid_changes' }, 400);

    const now = new Date();
    const byTable = new Map();
    for (const { t, id, row } of body.changes) {
      const _id = `${owner}:${id}`;
      const op = row
        ? { replaceOne: { filter: { _id }, replacement: { owner, ...row, _syncedAt: now }, upsert: true } }
        : { deleteOne: { filter: { _id } } };
      if (!byTable.has(t)) byTable.set(t, []);
      byTable.get(t).push(op);
    }
    for (const [t, ops] of byTable) await (await table(t)).bulkWrite(ops, { ordered: true });
    await devices.updateOne({ _id: owner }, { $set: { schema: body.schema, lastSeen: now } }, { upsert: true });
    return c.json({ ok: true, applied: body.changes.length });
  });

/** Everything this phone has synced, in the app's backup format (used for "Restore from cloud"). */
app.get('/v1/snapshot', async (c) => {
  const owner = c.get('owner');
  const device = await devices.findOne({ _id: owner });
  if (!device) return c.json({ error: 'not_found' }, 404);
  const tables = {};
  for (const name of await dataCollections()) {
    const rows = await db.collection(name).find({ owner }, { projection: { _id: 0, owner: 0, _syncedAt: 0 } }).toArray();
    if (rows.length) tables[name] = rows;
  }
  return c.json({ app: 'money-manager', schema: device.schema, createdAt: device.lastSeen.toISOString(), tables });
});

/** Removes all of this phone's data. Sent before a full re-upload so MongoDB mirrors the phone exactly. */
app.delete('/v1/data', async (c) => {
  const owner = c.get('owner');
  for (const name of await dataCollections()) await db.collection(name).deleteMany({ owner });
  await devices.deleteOne({ _id: owner });
  return c.json({ ok: true });
});

const server = serve({ fetch: app.fetch, port: Number(PORT), hostname: '0.0.0.0' }, (info) => {
  console.log(`Sync server listening on http://0.0.0.0:${info.port}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => { server.close(); void client.close().finally(() => process.exit(0)); });
}
