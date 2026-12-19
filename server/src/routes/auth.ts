import { Hono } from 'hono';
import { MongoServerError, type ObjectId } from 'mongodb';
import { z } from 'zod';
import type { AccountDoc, Platform, SessionDoc } from '../db.ts';
import { body, clearRefreshCookie, clientIp, fail, refreshTokenFrom, setRefreshCookie, tooMany, type Ctx, type Env } from '../http.ts';
import { burnPasswordCheck, hashPassword, PASSWORD_MAX, PASSWORD_MIN, verifyPassword } from '../auth/password.ts';
import { ACCESS_TTL_SEC, signAccess, verifyAccess } from '../auth/tokens.ts';
import { activeSession, createSession, revokeAllSessions, revokeSession, rotateSession } from '../auth/sessions.ts';
import { consumeEmailToken, issueEmailToken } from '../auth/emailTokens.ts';
import { resetPasswordMail, verifyEmailMail } from '../lib/mail.ts';
import { sameHash, sha256 } from '../lib/crypto.ts';
import { requireAuth } from './requireAuth.ts';

/* ---------- request shapes ---------- */

export const emailField = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordField = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

const device = {
  client: z.enum(['android', 'web']),
  deviceId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  deviceName: z.string().trim().max(80).optional(),
};
const RegisterBody = z.object({ email: emailField, password: passwordField, ...device });
const LoginBody = z.object({ email: emailField, password: z.string().min(1).max(PASSWORD_MAX), ...device });
const RefreshBody = z.object({ refreshToken: z.string().max(300).optional() });
const TokenBody = z.object({ token: z.string().min(1).max(300) });
const ForgotBody = z.object({ email: emailField });
const ResetBody = z.object({ token: z.string().min(1).max(300), password: passwordField });

/* ---------- helpers ---------- */

export function publicAccount(a: AccountDoc) {
  return { id: a._id.toHexString(), email: a.email, emailVerified: !!a.emailVerifiedAt, createdAt: a.createdAt.toISOString() };
}

/** Access token in the body for everyone; the refresh token goes in the body (Android) or an HttpOnly cookie (web). */
async function signedIn(c: Ctx, account: AccountDoc, session: SessionDoc, refreshToken: string, status: 200 | 201 = 200) {
  const { cfg } = c.get('deps');
  const accessToken = await signAccess({ sub: account._id.toHexString(), sid: session._id }, cfg.jwtSecret);
  const out: Record<string, unknown> = { accessToken, expiresIn: ACCESS_TTL_SEC, account: publicAccount(account) };
  if (session.platform === 'web') setRefreshCookie(c, refreshToken);
  else out.refreshToken = refreshToken;
  return c.json(out, status);
}

async function sendVerification(c: Ctx, account: AccountDoc): Promise<void> {
  const { store, mailer, cfg } = c.get('deps');
  const token = await issueEmailToken(store, account._id, 'verify');
  await mailer.send(verifyEmailMail(account.email, `${cfg.appUrl}/verify-email?token=${token}`));
}

function sessionInfo(d: { client: Platform; deviceId?: string | undefined; deviceName?: string | undefined }) {
  return { platform: d.client, deviceId: d.deviceId ?? null, deviceName: d.deviceName ?? null };
}

/* ---------- routes ---------- */

export const authRoutes = new Hono<Env>();

authRoutes.use('*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

authRoutes.post('/register', async (c) => {
  const { store, limiters } = c.get('deps');
  const wait = limiters.registerIp.hit(clientIp(c));
  if (wait) return tooMany(c, wait);
  const b = await body(c, RegisterBody);
  if (!b.ok) return b.res;
  const { email, password } = b.data;
  if (password.trim().toLowerCase() === email) return fail(c, 400, 'weak_password');

  const now = new Date();
  const doc = { email, passwordHash: await hashPassword(password), emailVerifiedAt: null, createdAt: now, passwordChangedAt: now };
  let account: AccountDoc;
  try {
    const r = await store.accounts.insertOne(doc as AccountDoc);
    account = { ...doc, _id: r.insertedId };
  } catch (e) {
    if (e instanceof MongoServerError && e.code === 11000) return fail(c, 409, 'email_taken');
    throw e;
  }
  const { session, refreshToken } = await createSession(store, account._id, sessionInfo(b.data), now);
  // The account works without a confirmed email; a mail outage must not block sign-up.
  sendVerification(c, account).catch((e: unknown) => console.error('verification email failed:', e));
  return signedIn(c, account, session, refreshToken, 201);
});

authRoutes.post('/login', async (c) => {
  const { store, limiters } = c.get('deps');
  const ip = clientIp(c);
  const wait = limiters.loginIp.hit(ip);
  if (wait) return tooMany(c, wait);
  const b = await body(c, LoginBody);
  if (!b.ok) return b.res;
  const { email, password } = b.data;
  const waitEmail = limiters.loginEmail.hit(email);
  if (waitEmail) return tooMany(c, waitEmail);

  const account = await store.accounts.findOne({ email });
  if (!account) { await burnPasswordCheck(password); return fail(c, 401, 'invalid_credentials'); }
  if (!(await verifyPassword(account.passwordHash, password))) return fail(c, 401, 'invalid_credentials');
  limiters.loginEmail.reset(email);

  const { session, refreshToken } = await createSession(store, account._id, sessionInfo(b.data));
  return signedIn(c, account, session, refreshToken);
});

authRoutes.post('/refresh', async (c) => {
  const { store, limiters } = c.get('deps');
  const wait = limiters.refreshIp.hit(clientIp(c));
  if (wait) return tooMany(c, wait);
  const b = await body(c, RefreshBody);
  if (!b.ok) return b.res;
  const src = refreshTokenFrom(c, b.data.refreshToken);
  if (!src.token) return 'badOrigin' in src ? fail(c, 403, 'bad_origin') : fail(c, 401, 'session_expired');

  const r = await rotateSession(store, src.token);
  if (!r.ok) {
    // A race keeps the session: the other request already got the new token.
    if (r.reason === 'race') return fail(c, 409, 'refresh_race');
    if (src.via === 'cookie') clearRefreshCookie(c);
    return fail(c, 401, 'session_expired');
  }
  const account = await store.accounts.findOne({ _id: r.session.accountId });
  if (!account) { await revokeSession(store, r.session._id); return fail(c, 401, 'session_expired'); }
  return signedIn(c, account, r.session, r.refreshToken);
});

/** Signs out this device. Works with a valid access token, or with the refresh token if the access token has expired. */
authRoutes.post('/logout', async (c) => {
  const { store, cfg } = c.get('deps');
  const b = await body(c, RefreshBody);
  if (!b.ok) return b.res;
  const bearer = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '')?.[1];
  const claims = bearer ? await verifyAccess(bearer, cfg.jwtSecret) : null;
  if (claims) await revokeSession(store, claims.sid);
  else {
    const src = refreshTokenFrom(c, b.data.refreshToken);
    const m = src.token ? /^([^.]+)\.(.+)$/.exec(src.token) : null;
    if (m) {
      const s = await activeSession(store, m[1]!);
      if (s && sameHash(sha256(m[2]!), s.refreshHash)) await revokeSession(store, s._id);
    }
  }
  clearRefreshCookie(c);
  return c.json({ ok: true });
});

authRoutes.post('/verify-email', async (c) => {
  const { store, limiters } = c.get('deps');
  const wait = limiters.tokenIp.hit(clientIp(c));
  if (wait) return tooMany(c, wait);
  const b = await body(c, TokenBody);
  if (!b.ok) return b.res;
  const accountId = await consumeEmailToken(store, b.data.token, 'verify');
  if (!accountId) return fail(c, 400, 'invalid_token');
  await store.accounts.updateOne({ _id: accountId, emailVerifiedAt: null }, { $set: { emailVerifiedAt: new Date() } });
  return c.json({ ok: true });
});

authRoutes.post('/resend-verification', requireAuth, async (c) => {
  const { store, limiters } = c.get('deps');
  const accountId: ObjectId = c.get('accountId');
  const wait = limiters.emailAddress.hit(`verify:${accountId.toHexString()}`);
  if (wait) return tooMany(c, wait);
  const account = await store.accounts.findOne({ _id: accountId });
  if (!account) return fail(c, 401, 'unauthorized');
  if (account.emailVerifiedAt) return c.json({ ok: true, alreadyVerified: true });
  await sendVerification(c, account);
  return c.json({ ok: true });
});

/** Always answers the same way, so it cannot be used to find out which emails have accounts. */
authRoutes.post('/forgot-password', async (c) => {
  const { store, limiters, mailer, cfg } = c.get('deps');
  const wait = limiters.emailIp.hit(clientIp(c));
  if (wait) return tooMany(c, wait);
  const b = await body(c, ForgotBody);
  if (!b.ok) return b.res;
  const { email } = b.data;
  if (limiters.emailAddress.hit(`reset:${email}`)) return c.json({ ok: true });
  const account = await store.accounts.findOne({ email });
  if (account) {
    const token = await issueEmailToken(store, account._id, 'reset');
    mailer.send(resetPasswordMail(email, `${cfg.appUrl}/reset-password?token=${token}`))
      .catch((e: unknown) => console.error('reset email failed:', e));
  }
  return c.json({ ok: true });
});

/** The link proves the user owns the email, so it also confirms the email. Every device is signed out. */
authRoutes.post('/reset-password', async (c) => {
  const { store, limiters } = c.get('deps');
  const wait = limiters.tokenIp.hit(clientIp(c));
  if (wait) return tooMany(c, wait);
  const b = await body(c, ResetBody);
  if (!b.ok) return b.res;
  const accountId = await consumeEmailToken(store, b.data.token, 'reset');
  if (!accountId) return fail(c, 400, 'invalid_token');
  const account = await store.accounts.findOne({ _id: accountId });
  if (!account) return fail(c, 400, 'invalid_token');
  if (b.data.password.trim().toLowerCase() === account.email) return fail(c, 400, 'weak_password');
  const now = new Date();
  await store.accounts.updateOne({ _id: accountId }, {
    $set: { passwordHash: await hashPassword(b.data.password), passwordChangedAt: now, emailVerifiedAt: account.emailVerifiedAt ?? now },
  });
  await revokeAllSessions(store, accountId, undefined, now);
  return c.json({ ok: true });
});
