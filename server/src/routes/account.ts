import { Hono } from 'hono';
import { z } from 'zod';
import { body, fail, tooMany, type Env } from '../http.ts';
import { hashPassword, PASSWORD_MAX, verifyPassword } from '../auth/password.ts';
import { revokeAllSessions, revokeSession } from '../auth/sessions.ts';
import { passwordField, publicAccount } from './auth.ts';
import { requireAuth } from './requireAuth.ts';

const ChangePasswordBody = z.object({ current: z.string().min(1).max(PASSWORD_MAX), next: passwordField });
const DeleteBody = z.object({ password: z.string().min(1).max(PASSWORD_MAX) });

/** Signed-in routes: profile, devices, password, account deletion. */
export const accountRoutes = new Hono<Env>();
accountRoutes.use('*', requireAuth);
accountRoutes.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });

accountRoutes.get('/me', async (c) => {
  const { store } = c.get('deps');
  const account = await store.accounts.findOne({ _id: c.get('accountId') });
  if (!account) return fail(c, 401, 'unauthorized');
  return c.json({ account: publicAccount(account) });
});

/** Signed-in devices, most recently used first. */
accountRoutes.get('/sessions', async (c) => {
  const { store } = c.get('deps');
  const current = c.get('session')._id;
  const list = await store.sessions
    .find({ accountId: c.get('accountId'), revokedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ lastUsedAt: -1 }).limit(100).toArray();
  return c.json({
    sessions: list.map((s) => ({
      id: s._id, platform: s.platform, deviceName: s.deviceName, createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(), current: s._id === current,
    })),
  });
});

accountRoutes.delete('/sessions/:id', async (c) => {
  const { store } = c.get('deps');
  const id = c.req.param('id');
  const s = await store.sessions.findOne({ _id: id, accountId: c.get('accountId'), revokedAt: null });
  if (!s) return fail(c, 404, 'not_found');
  await revokeSession(store, s._id);
  return c.json({ ok: true });
});

/** Keeps this device signed in; every other device is signed out. */
accountRoutes.post('/account/password', async (c) => {
  const { store, limiters } = c.get('deps');
  const accountId = c.get('accountId');
  const wait = limiters.passwordAccount.hit(accountId.toHexString());
  if (wait) return tooMany(c, wait);
  const b = await body(c, ChangePasswordBody);
  if (!b.ok) return b.res;
  const account = await store.accounts.findOne({ _id: accountId });
  if (!account) return fail(c, 401, 'unauthorized');
  if (!(await verifyPassword(account.passwordHash, b.data.current))) return fail(c, 403, 'wrong_password');
  if (b.data.next.trim().toLowerCase() === account.email) return fail(c, 400, 'weak_password');
  const now = new Date();
  await store.accounts.updateOne({ _id: accountId }, { $set: { passwordHash: await hashPassword(b.data.next), passwordChangedAt: now } });
  await revokeAllSessions(store, accountId, c.get('session')._id, now);
  return c.json({ ok: true });
});

/** Deletes the account, its sessions, links and all synced data. Data on devices is not touched. */
accountRoutes.delete('/account', async (c) => {
  const { store, limiters } = c.get('deps');
  const accountId = c.get('accountId');
  const wait = limiters.passwordAccount.hit(accountId.toHexString());
  if (wait) return tooMany(c, wait);
  const b = await body(c, DeleteBody);
  if (!b.ok) return b.res;
  const account = await store.accounts.findOne({ _id: accountId });
  if (!account) return fail(c, 401, 'unauthorized');
  if (!(await verifyPassword(account.passwordHash, b.data.password))) return fail(c, 403, 'wrong_password');
  // Synced rows (sync v2, Phase 4) live in `records` keyed by account.
  await store.db.collection('records').deleteMany({ a: accountId });
  await store.sessions.deleteMany({ accountId });
  await store.emailTokens.deleteMany({ accountId });
  await store.accounts.deleteOne({ _id: accountId });
  return c.json({ ok: true });
});
