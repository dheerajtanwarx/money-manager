import { sign, verify } from 'hono/jwt';

/** Access tokens are short-lived; refresh tokens (sessions.ts) keep a device signed in. */
export const ACCESS_TTL_SEC = 15 * 60;

export interface AccessClaims { sub: string; sid: string }

export async function signAccess(claims: AccessClaims, secret: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  return sign({ sub: claims.sub, sid: claims.sid, iat: nowSec, exp: nowSec + ACCESS_TTL_SEC, typ: 'access' }, secret, 'HS256');
}

/** Returns the claims, or null for anything invalid, expired or not an access token. */
export async function verifyAccess(token: string, secret: string): Promise<AccessClaims | null> {
  try {
    const p = await verify(token, secret, 'HS256');
    if (p.typ !== 'access' || typeof p.sub !== 'string' || typeof p.sid !== 'string') return null;
    return { sub: p.sub, sid: p.sid };
  } catch {
    return null;
  }
}
