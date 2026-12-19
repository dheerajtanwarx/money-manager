import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useSettings } from '../settings/store';
import { useAccount, type Account } from './store';

/**
 * Phone side of the account API (server/src/routes). The refresh token is kept in the Android
 * Keystore-backed SecureStore; the short-lived access token only in memory. Signing in needs the
 * internet; once signed in, the app opens offline as before (the account is cached).
 */

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
const TIMEOUT_MS = 20_000;
const K_REFRESH = 'mm.refreshToken';
const K_ACCOUNT = 'mm.account';

export const PASSWORD_MIN = 8;

export function accountConfigured(): boolean {
  return API_URL.length > 0;
}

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

export interface DeviceSession { id: string; platform: 'android' | 'web'; deviceName: string | null; createdAt: string; lastUsedAt: string; current: boolean }

let accessToken: string | null = null;
let accessExpiresAt = 0;

async function raw(method: string, path: string, body?: unknown, token?: string | null): Promise<Record<string, unknown>> {
  if (!accountConfigured()) throw new ApiError(0, 'not_configured');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch {
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
  }
  let json: Record<string, unknown> = {};
  try { json = (await res.json()) as Record<string, unknown>; } catch { /* empty body */ }
  if (!res.ok) throw new ApiError(res.status, typeof json.error === 'string' ? json.error : 'server_error', typeof json.retryAfter === 'number' ? json.retryAfter : undefined);
  return json;
}

/* ---------- device ---------- */

/** Random id for this install, kept with the device-only settings (never synced or backed up). */
export async function deviceId(): Promise<string> {
  const s = useSettings.getState();
  const existing = s.values.deviceId;
  if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
  const id = Crypto.randomUUID().replace(/-/g, '');
  await s.set('deviceId', id);
  return id;
}

async function device() {
  return { client: 'android' as const, deviceId: await deviceId(), deviceName: (Constants.deviceName ?? '').slice(0, 80) || undefined };
}

/* ---------- session state ---------- */

interface SignedIn { accessToken: string; expiresIn: number; refreshToken?: string; account: Account }

async function signedIn(r: SignedIn): Promise<Account> {
  accessToken = r.accessToken;
  accessExpiresAt = Date.now() + (r.expiresIn - 60) * 1000;
  if (r.refreshToken) await SecureStore.setItemAsync(K_REFRESH, r.refreshToken);
  await SecureStore.setItemAsync(K_ACCOUNT, JSON.stringify(r.account));
  useAccount.getState().setAccount(r.account);
  return r.account;
}

/** Forgets the session on this phone. Local data is not touched. */
async function signedOut(): Promise<void> {
  accessToken = null;
  accessExpiresAt = 0;
  await SecureStore.deleteItemAsync(K_REFRESH).catch(() => undefined);
  await SecureStore.deleteItemAsync(K_ACCOUNT).catch(() => undefined);
  useAccount.getState().setAccount(null);
}

/** Called once at startup: shows the cached account immediately, without network. */
export async function loadStoredAccount(): Promise<void> {
  try {
    const [token, json] = await Promise.all([SecureStore.getItemAsync(K_REFRESH), SecureStore.getItemAsync(K_ACCOUNT)]);
    useAccount.getState().setAccount(token && json ? (JSON.parse(json) as Account) : null);
  } catch {
    useAccount.getState().setAccount(null);
  }
}

let refreshing: Promise<boolean> | null = null;

/** Swaps the stored refresh token for a new pair. False = the session ended (signed out elsewhere, password reset). */
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const token = await SecureStore.getItemAsync(K_REFRESH);
        if (!token) { await signedOut(); return false; }
        try {
          await signedIn((await raw('POST', '/auth/refresh', { refreshToken: token })) as unknown as SignedIn);
          return true;
        } catch (e) {
          if (e instanceof ApiError && e.code === 'refresh_race' && attempt === 0) { await new Promise((r) => setTimeout(r, 400)); continue; }
          if (e instanceof ApiError && e.status === 401) { await signedOut(); return false; }
          throw e; // offline or server down: keep the session and try again later
        }
      }
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** A signed-in request; renews the access token when needed. Used by sync. */
export async function authed<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!accessToken || Date.now() >= accessExpiresAt) {
    if (!(await refresh())) throw new ApiError(401, 'session_expired');
  }
  try {
    return (await raw(method, path, body, accessToken)) as T;
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    if (!(await refresh())) throw new ApiError(401, 'session_expired');
    return (await raw(method, path, body, accessToken)) as T;
  }
}

/* ---------- actions ---------- */

export async function signIn(email: string, password: string): Promise<Account> {
  return signedIn((await raw('POST', '/auth/login', { email, password, ...(await device()) })) as unknown as SignedIn);
}

export async function signUp(email: string, password: string): Promise<Account> {
  return signedIn((await raw('POST', '/auth/register', { email, password, ...(await device()) })) as unknown as SignedIn);
}

/** Signs out on the server when online; always forgets the session on this phone. */
export async function signOut(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(K_REFRESH);
    await raw('POST', '/auth/logout', token ? { refreshToken: token } : {}, accessToken);
  } catch { /* offline: the session expires on the server by itself */ }
  await signedOut();
}

export async function forgotPassword(email: string): Promise<void> { await raw('POST', '/auth/forgot-password', { email }); }
export async function resendVerification(): Promise<void> { await authed('POST', '/auth/resend-verification', {}); }

/** Refreshes the cached account (e.g. after the email was confirmed on the web). */
export async function refreshAccount(): Promise<Account> {
  const r = await authed<{ account: Account }>('GET', '/me');
  await SecureStore.setItemAsync(K_ACCOUNT, JSON.stringify(r.account));
  useAccount.getState().setAccount(r.account);
  return r.account;
}

export async function listSessions(): Promise<DeviceSession[]> { return (await authed<{ sessions: DeviceSession[] }>('GET', '/sessions')).sessions; }
export async function revokeSession(id: string): Promise<void> { await authed('DELETE', `/sessions/${encodeURIComponent(id)}`); }
export async function changePassword(current: string, next: string): Promise<void> { await authed('POST', '/account/password', { current, next }); }
export async function deleteAccount(password: string): Promise<void> {
  await authed('DELETE', '/account', { password });
  await signedOut();
}
