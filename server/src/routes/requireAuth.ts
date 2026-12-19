import { createMiddleware } from 'hono/factory';
import { ObjectId } from 'mongodb';
import type { Env } from '../http.ts';
import { verifyAccess } from '../auth/tokens.ts';
import { activeSession, touchSession } from '../auth/sessions.ts';

/**
 * Requires `Authorization: Bearer <access token>` whose session is still active, so signing a device
 * out (or resetting the password) takes effect immediately, not when the token expires.
 */
export const requireAuth = createMiddleware<Env>(async (c, next) => {
  const { cfg, store } = c.get('deps');
  const token = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1];
  const claims = token ? await verifyAccess(token, cfg.jwtSecret) : null;
  if (!claims || !ObjectId.isValid(claims.sub)) return c.json({ error: 'unauthorized' }, 401);
  const session = await activeSession(store, claims.sid);
  if (!session || session.accountId.toHexString() !== claims.sub) return c.json({ error: 'unauthorized' }, 401);
  c.set('accountId', session.accountId);
  c.set('session', session);
  void touchSession(store, session).catch(() => undefined);
  await next();
});
