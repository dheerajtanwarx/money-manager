import type { Context } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { ObjectId } from 'mongodb';
import type { z } from 'zod';
import type { Config } from './config.ts';
import type { SessionDoc, Store } from './db.ts';
import type { Mailer } from './lib/mail.ts';
import type { Limiters } from './lib/rateLimit.ts';
import type { KeyedMutex } from './lib/mutex.ts';
import { SESSION_TTL_MS } from './auth/sessions.ts';

export interface Deps { cfg: Config; store: Store; mailer: Mailer; limiters: Limiters; mutex: KeyedMutex }

export type Env = {
  Variables: { deps: Deps; accountId: ObjectId; session: SessionDoc };
};
export type Ctx = Context<Env>;

export function fail(c: Ctx, status: 400 | 401 | 403 | 404 | 409 | 413 | 429, error: string, extra: Record<string, unknown> = {}) {
  return c.json({ error, ...extra }, status);
}

export function tooMany(c: Ctx, retryAfterSec: number) {
  c.header('Retry-After', String(retryAfterSec));
  return fail(c, 429, 'rate_limited', { retryAfter: retryAfterSec });
}

/** Parses a JSON body against a schema. Returns the data, or a 400 response to send back. */
export async function body<S extends z.ZodType>(c: Ctx, schema: S): Promise<{ ok: true; data: z.infer<S> } | { ok: false; res: Response }> {
  let raw: unknown;
  try { raw = await c.req.json(); } catch { return { ok: false, res: fail(c, 400, 'invalid_json') }; }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const fields = [...new Set(r.error.issues.map((i) => String(i.path[0] ?? '')))].filter(Boolean);
    return { ok: false, res: fail(c, 400, 'invalid_request', { fields }) };
  }
  return { ok: true, data: r.data };
}

/** Client IP for rate limiting. Behind our own proxy, the right-most X-Forwarded-For entry is the one it added. */
export function clientIp(c: Ctx): string {
  const { cfg } = c.get('deps');
  if (cfg.trustProxy) {
    const xff = c.req.header('x-forwarded-for');
    const last = xff?.split(',').map((s) => s.trim()).filter(Boolean).pop();
    if (last) return last;
  }
  try { return getConnInfo(c).remote.address ?? 'unknown'; } catch { return 'unknown'; }
}

/* ---------- web refresh cookie ---------- */

/** __Secure- prefix in production: browsers then refuse it over plain HTTP. */
export function cookieName(cfg: Config): string {
  return cfg.production ? '__Secure-mm_refresh' : 'mm_refresh';
}
const COOKIE_PATH = '/api/auth';

export function setRefreshCookie(c: Ctx, token: string): void {
  const { cfg } = c.get('deps');
  setCookie(c, cookieName(cfg), token, {
    httpOnly: true, secure: cfg.production, sameSite: 'Strict', path: COOKIE_PATH, maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearRefreshCookie(c: Ctx): void {
  const { cfg } = c.get('deps');
  deleteCookie(c, cookieName(cfg), { path: COOKIE_PATH, secure: cfg.production });
}

/**
 * The refresh token from the Android body, or from the web cookie. Cookie use additionally requires
 * an Origin header equal to the web app's own origin (CSRF defence on top of SameSite=Strict).
 */
export function refreshTokenFrom(c: Ctx, bodyToken: string | undefined): { token: string; via: 'body' | 'cookie' } | { token: null; via: null; badOrigin?: true } {
  if (bodyToken) return { token: bodyToken, via: 'body' };
  const { cfg } = c.get('deps');
  const cookie = getCookie(c, cookieName(cfg));
  if (!cookie) return { token: null, via: null };
  if (c.req.header('origin') !== new URL(cfg.appUrl).origin) return { token: null, via: null, badOrigin: true };
  return { token: cookie, via: 'cookie' };
}
