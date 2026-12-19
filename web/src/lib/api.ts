'use client';

/**
 * Browser side of the auth API. The access token lives only in this module's memory; the refresh
 * token is an HttpOnly cookie the page cannot read. After a reload the session is restored by
 * calling /api/auth/refresh, which sends the cookie.
 */

export interface Account { id: string; email: string; emailVerified: boolean; createdAt: string }
export interface Session { id: string; platform: 'android' | 'web'; deviceName: string | null; createdAt: string; lastUsedAt: string; current: boolean }

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;
  constructor(status: number, code: string, retryAfter?: number) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

let accessToken: string | null = null;
let accessExpiresAt = 0;
let current: Account | null = null;
const listeners = new Set<(a: Account | null) => void>();

export function onAccountChange(fn: (a: Account | null) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function setAccount(a: Account | null) {
  current = a;
  for (const fn of listeners) fn(a);
}
export function currentAccount(): Account | null { return current; }

async function raw(method: string, path: string, body?: unknown, token?: string | null): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  let json: Record<string, unknown> = {};
  try { json = (await res.json()) as Record<string, unknown>; } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(res.status, typeof json.error === 'string' ? json.error : 'server_error', typeof json.retryAfter === 'number' ? json.retryAfter : undefined);
  return json;
}

interface SignedIn { accessToken: string; expiresIn: number; account: Account }
function signedIn(r: SignedIn): Account {
  accessToken = r.accessToken;
  // Renew a minute early so a request never goes out with a token about to expire.
  accessExpiresAt = Date.now() + (r.expiresIn - 60) * 1000;
  setAccount(r.account);
  return r.account;
}
function signedOut() {
  accessToken = null;
  accessExpiresAt = 0;
  setAccount(null);
}

/* ---------- device identity (not a secret: it only labels this browser in the device list) ---------- */

function deviceId(): string {
  let id = localStorage.getItem('mm.deviceId');
  if (!id) { id = crypto.randomUUID().replace(/-/g, ''); localStorage.setItem('mm.deviceId', id); }
  return id;
}
function deviceName(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}
const device = () => ({ client: 'web' as const, deviceId: deviceId(), deviceName: deviceName() });

/* ---------- session ---------- */

let refreshing: Promise<Account | null> | null = null;

/** Gets a new access token using the cookie. One request at a time; another tab winning the race is retried once. */
export function refresh(): Promise<Account | null> {
  refreshing ??= (async () => {
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return signedIn((await raw('POST', '/auth/refresh', {})) as SignedIn);
        } catch (e) {
          if (e instanceof ApiError && e.code === 'refresh_race' && attempt === 0) { await new Promise((r) => setTimeout(r, 400)); continue; }
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { signedOut(); return null; }
          throw e;
        }
      }
      signedOut();
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Restores the session after a page load. Null = not signed in. */
export async function restoreSession(): Promise<Account | null> {
  if (accessToken && Date.now() < accessExpiresAt) return current;
  return refresh();
}

/** Calls a signed-in endpoint, renewing the access token when needed. */
async function authed<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!accessToken || Date.now() >= accessExpiresAt) {
    if (!(await refresh())) throw new ApiError(401, 'unauthorized');
  }
  try {
    return (await raw(method, path, body, accessToken)) as T;
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    if (!(await refresh())) throw e;
    return (await raw(method, path, body, accessToken)) as T;
  }
}

/* ---------- actions ---------- */

export async function login(email: string, password: string): Promise<Account> {
  return signedIn((await raw('POST', '/auth/login', { email, password, ...device() })) as SignedIn);
}

export async function register(email: string, password: string): Promise<Account> {
  return signedIn((await raw('POST', '/auth/register', { email, password, ...device() })) as SignedIn);
}

export async function logout(): Promise<void> {
  try { await raw('POST', '/auth/logout', {}, accessToken); } finally { signedOut(); }
}

export async function forgotPassword(email: string): Promise<void> { await raw('POST', '/auth/forgot-password', { email }); }
export async function resetPassword(token: string, password: string): Promise<void> { await raw('POST', '/auth/reset-password', { token, password }); }
export async function verifyEmail(token: string): Promise<void> { await raw('POST', '/auth/verify-email', { token }); }
export async function resendVerification(): Promise<void> { await authed('POST', '/auth/resend-verification', {}); }

export async function me(): Promise<Account> {
  const r = await authed<{ account: Account }>('GET', '/me');
  setAccount(r.account);
  return r.account;
}
export async function listSessions(): Promise<Session[]> { return (await authed<{ sessions: Session[] }>('GET', '/sessions')).sessions; }
export async function revokeSession(id: string): Promise<void> { await authed('DELETE', `/sessions/${encodeURIComponent(id)}`); }
export async function changePassword(currentPassword: string, next: string): Promise<void> { await authed('POST', '/account/password', { current: currentPassword, next }); }
export async function deleteAccount(password: string): Promise<void> {
  await authed('DELETE', '/account', { password });
  signedOut();
}

/* ---------- messages ---------- */

export const PASSWORD_MIN = 8;

export function errorMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (e.code) {
    case 'network': return 'Cannot reach the server. Check your internet connection.';
    case 'invalid_credentials': return 'Wrong email or password.';
    case 'email_taken': return 'An account with this email already exists. Try signing in.';
    case 'weak_password': return 'Choose a password that is different from your email.';
    case 'invalid_request': return `Please check the form. Passwords need at least ${PASSWORD_MIN} characters.`;
    case 'invalid_token': return 'This link is invalid, already used or expired. Request a new one.';
    case 'wrong_password': return 'Your current password is not correct.';
    case 'rate_limited': return `Too many attempts. Try again in ${Math.ceil((e.retryAfter ?? 60) / 60)} minute(s).`;
    case 'unauthorized': case 'session_expired': return 'Your session has ended. Please sign in again.';
    default: return 'Something went wrong. Please try again.';
  }
}
