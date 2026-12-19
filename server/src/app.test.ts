/**
 * End-to-end tests of the auth API against a real, throwaway MongoDB database.
 * Needs MONGODB_TEST_URI (e.g. a local mongod); never point it at production. Skipped when unset.
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm test
 */
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Hono } from 'hono';
import { createApp } from './app.ts';
import type { Config } from './config.ts';
import { connect, type Store } from './db.ts';
import type { Env } from './http.ts';
import type { Mail } from './lib/mail.ts';
import { createLimiters } from './lib/rateLimit.ts';
import { KeyedMutex } from './lib/mutex.ts';
import { loadSchema } from './schema.ts';

const URI = process.env.MONGODB_TEST_URI;
const APP_URL = 'http://localhost:3000';

const cfg: Config = {
  mongoUri: URI ?? '', mongoDb: `mm_test_${process.pid}_${Date.now()}`, port: 0,
  jwtSecret: 'test-secret-test-secret-test-secret-123', appUrl: APP_URL, smtpUrl: '', mailFrom: 'test',
  trustProxy: false, production: false,
};

let store: Store;
let app: Hono<Env>;
let mails: Mail[];

type Json = Record<string, any>;
async function call(method: string, path: string, opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await app.request(path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let json: Json = {};
  try { json = JSON.parse(text) as Json; } catch { /* not JSON */ }
  return { status: res.status, json, headers: res.headers };
}

const creds = { email: 'Owner@Example.com', password: 'correct horse battery' };
const android = { client: 'android', deviceId: 'device-aaaa-1', deviceName: 'Pixel' };

async function register(extra: Json = {}) {
  return call('POST', '/api/auth/register', { body: { ...creds, ...android, ...extra } });
}
async function login(extra: Json = {}) {
  return call('POST', '/api/auth/login', { body: { ...creds, ...android, ...extra } });
}
async function waitForMail(n: number) {
  for (let i = 0; i < 50 && mails.length < n; i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(mails.length >= n, `expected ${n} email(s), got ${mails.length}`);
}
const linkToken = (m: Mail) => /token=([A-Za-z0-9_-]+)/.exec(m.text)![1]!;

describe('auth API', { skip: !URI && 'MONGODB_TEST_URI not set' }, () => {
  let schema: Awaited<ReturnType<typeof loadSchema>>;
  before(async () => { store = await connect(URI!, cfg.mongoDb); schema = await loadSchema(); });
  after(async () => { await store.db.dropDatabase(); await store.close(); });
  beforeEach(async () => {
    await Promise.all([store.accounts.deleteMany({}), store.sessions.deleteMany({}), store.emailTokens.deleteMany({})]);
    mails = [];
    app = createApp({ cfg, store, mailer: { send: async (m) => { mails.push(m); } }, limiters: createLimiters(), mutex: new KeyedMutex() }, schema);
  });

  test('register: lower-cases email, returns tokens to Android, rejects duplicates and weak passwords', async () => {
    const r = await register();
    assert.equal(r.status, 201);
    assert.equal(r.json.account.email, 'owner@example.com');
    assert.equal(r.json.account.emailVerified, false);
    assert.ok(r.json.accessToken && r.json.refreshToken);
    assert.equal((await register()).status, 409);
    assert.equal((await register({ email: 'b@example.com', password: 'short' })).status, 400);
    assert.equal((await register({ email: 'c@example.com', password: 'c@example.com' })).json.error, 'weak_password');
    const stored = await store.accounts.findOne({ email: 'owner@example.com' });
    assert.match(stored!.passwordHash, /^\$argon2id\$/);
  });

  test('login: wrong password and unknown email give the same error', async () => {
    await register();
    assert.deepEqual((await login({ password: 'nope nope nope' })).json, { error: 'invalid_credentials' });
    assert.deepEqual((await login({ email: 'ghost@example.com' })).json, { error: 'invalid_credentials' });
    const ok = await login({ email: '  OWNER@example.com ' });
    assert.equal(ok.status, 200);
    const me = await call('GET', '/api/me', { token: ok.json.accessToken });
    assert.equal(me.json.account.email, 'owner@example.com');
    assert.equal((await call('GET', '/api/me')).status, 401);
    assert.equal((await call('GET', '/api/me', { token: 'garbage' })).status, 401);
  });

  test('refresh rotates; an immediate double refresh is a race, a late reuse revokes the session', async () => {
    const first = (await register()).json;
    const r1 = await call('POST', '/api/auth/refresh', { body: { refreshToken: first.refreshToken } });
    assert.equal(r1.status, 200);
    assert.notEqual(r1.json.refreshToken, first.refreshToken);

    const race = await call('POST', '/api/auth/refresh', { body: { refreshToken: first.refreshToken } });
    assert.equal(race.status, 409);
    assert.equal((await call('GET', '/api/me', { token: r1.json.accessToken })).status, 200, 'race keeps the session');

    await store.sessions.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - 120_000) } });
    const reuse = await call('POST', '/api/auth/refresh', { body: { refreshToken: first.refreshToken } });
    assert.equal(reuse.status, 401);
    assert.equal((await call('POST', '/api/auth/refresh', { body: { refreshToken: r1.json.refreshToken } })).status, 401, 'stolen-token reuse kills the session');
    assert.equal((await call('GET', '/api/me', { token: r1.json.accessToken })).status, 401, 'and its access tokens');
  });

  test('web: refresh token only in an HttpOnly SameSite=Strict cookie, refresh requires our Origin', async () => {
    const r = await register({ client: 'web' });
    assert.equal(r.json.refreshToken, undefined);
    const setCookie = r.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /mm_refresh=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    assert.match(setCookie, /Path=\/api\/auth/);
    const cookie = setCookie.split(';')[0]!;

    assert.equal((await call('POST', '/api/auth/refresh', { body: {}, headers: { cookie } })).status, 403);
    assert.equal((await call('POST', '/api/auth/refresh', { body: {}, headers: { cookie, origin: 'https://evil.example' } })).status, 403);
    const ok = await call('POST', '/api/auth/refresh', { body: {}, headers: { cookie, origin: APP_URL } });
    assert.equal(ok.status, 200);
    assert.ok(ok.json.accessToken);
    assert.match(ok.headers.get('set-cookie') ?? '', /mm_refresh=/);
  });

  test('logout, device list and signing out another device take effect immediately', async () => {
    const phone = (await register()).json;
    const web = (await login({ client: 'web', deviceName: 'Chrome' })).json;
    const list = await call('GET', '/api/sessions', { token: phone.accessToken });
    assert.equal(list.json.sessions.length, 2);
    const other = list.json.sessions.find((s: Json) => !s.current);
    assert.equal(other.platform, 'web');

    assert.equal((await call('DELETE', `/api/sessions/${other.id}`, { token: phone.accessToken })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: web.accessToken })).status, 401);

    assert.equal((await call('POST', '/api/auth/logout', { body: {}, token: phone.accessToken })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: phone.accessToken })).status, 401);
    assert.equal((await call('POST', '/api/auth/refresh', { body: { refreshToken: phone.refreshToken } })).status, 401);
  });

  test('email verification link works once', async () => {
    const r = (await register()).json;
    await waitForMail(1);
    assert.match(mails[0]!.text, new RegExp(`^${APP_URL}/verify-email\\?token=`, 'm'));
    const token = linkToken(mails[0]!);
    assert.equal((await call('POST', '/api/auth/verify-email', { body: { token } })).status, 200);
    assert.equal((await call('POST', '/api/auth/verify-email', { body: { token } })).status, 400);
    assert.equal((await call('GET', '/api/me', { token: r.accessToken })).json.account.emailVerified, true);
    const again = await call('POST', '/api/auth/resend-verification', { body: {}, token: r.accessToken });
    assert.equal(again.json.alreadyVerified, true);
  });

  test('forgot/reset password: same answer for unknown emails, reset signs out everywhere and verifies email', async () => {
    const r = (await register()).json;
    await waitForMail(1);
    mails = [];
    assert.deepEqual((await call('POST', '/api/auth/forgot-password', { body: { email: 'ghost@example.com' } })).json, { ok: true });
    assert.deepEqual((await call('POST', '/api/auth/forgot-password', { body: { email: creds.email } })).json, { ok: true });
    await waitForMail(1);
    assert.equal(mails.length, 1);
    const token = linkToken(mails[0]!);
    assert.equal((await call('POST', '/api/auth/reset-password', { body: { token, password: 'a brand new password' } })).status, 200);
    assert.equal((await call('POST', '/api/auth/reset-password', { body: { token, password: 'another one here' } })).status, 400);
    assert.equal((await call('GET', '/api/me', { token: r.accessToken })).status, 401);
    assert.equal((await login()).status, 401);
    const ok = await login({ password: 'a brand new password' });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.account.emailVerified, true);
  });

  test('change password keeps this device, signs out the others', async () => {
    const phone = (await register()).json;
    const web = (await login({ client: 'web' })).json;
    assert.equal((await call('POST', '/api/account/password', { token: phone.accessToken, body: { current: 'wrong password', next: 'new password 123' } })).status, 403);
    assert.equal((await call('POST', '/api/account/password', { token: phone.accessToken, body: { current: creds.password, next: 'new password 123' } })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: phone.accessToken })).status, 200);
    assert.equal((await call('GET', '/api/me', { token: web.accessToken })).status, 401);
    assert.equal((await login({ password: 'new password 123' })).status, 200);
  });

  test('delete account needs the password and removes everything', async () => {
    const phone = (await register()).json;
    assert.equal((await call('DELETE', '/api/account', { token: phone.accessToken, body: { password: 'wrong' } })).status, 403);
    assert.equal((await call('DELETE', '/api/account', { token: phone.accessToken, body: { password: creds.password } })).status, 200);
    assert.equal(await store.accounts.countDocuments(), 0);
    assert.equal(await store.sessions.countDocuments(), 0);
    assert.equal((await login()).status, 401);
  });

  test('login attempts per email are rate limited', async () => {
    await register();
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await login({ password: `wrong ${i} xxxxx` })).status;
    assert.equal(last, 429);
  });
});
