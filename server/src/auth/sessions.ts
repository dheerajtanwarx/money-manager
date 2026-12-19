import type { ObjectId } from 'mongodb';
import type { Platform, SessionDoc, Store } from '../db.ts';
import { randomToken, sameHash, sha256 } from '../lib/crypto.ts';

/** A device stays signed in while it is used at least once every 60 days. */
export const SESSION_TTL_MS = 60 * 24 * 3600 * 1000;
/** Two refreshes racing with the same token (e.g. app resumed twice) within this window are not treated as theft. */
const RACE_GRACE_MS = 30_000;

export interface NewSession { platform: Platform; deviceId: string | null; deviceName: string | null }

function splitToken(token: string): { id: string; secret: string } | null {
  const m = /^([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{32,128})$/.exec(token);
  return m ? { id: m[1]!, secret: m[2]! } : null;
}

export async function createSession(store: Store, accountId: ObjectId, info: NewSession, now = new Date()): Promise<{ session: SessionDoc; refreshToken: string }> {
  const id = randomToken(16);
  const secret = randomToken(32);
  const session: SessionDoc = {
    _id: id, accountId, platform: info.platform, deviceId: info.deviceId, deviceName: info.deviceName,
    refreshHash: sha256(secret), prevHash: null, rotatedAt: now, createdAt: now, lastUsedAt: now,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS), revokedAt: null,
  };
  await store.sessions.insertOne(session);
  return { session, refreshToken: `${id}.${secret}` };
}

export type RotateResult =
  | { ok: true; session: SessionDoc; refreshToken: string }
  | { ok: false; reason: 'invalid' | 'race' | 'reused' };

/**
 * Swaps a refresh token for a new one (rotation). Presenting an already-used token outside the
 * short race window means it was copied: the whole session is revoked.
 */
export async function rotateSession(store: Store, token: string, now = new Date()): Promise<RotateResult> {
  const parts = splitToken(token);
  if (!parts) return { ok: false, reason: 'invalid' };
  const s = await store.sessions.findOne({ _id: parts.id });
  if (!s || s.revokedAt || s.expiresAt <= now) return { ok: false, reason: 'invalid' };

  const presented = sha256(parts.secret);
  if (sameHash(presented, s.refreshHash)) {
    const secret = randomToken(32);
    const next = {
      refreshHash: sha256(secret), prevHash: presented, rotatedAt: now, lastUsedAt: now,
      expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    };
    // Only succeeds if nobody rotated in between.
    const r = await store.sessions.updateOne({ _id: s._id, refreshHash: presented, revokedAt: null }, { $set: next });
    if (r.modifiedCount !== 1) return { ok: false, reason: 'race' };
    return { ok: true, session: { ...s, ...next }, refreshToken: `${s._id}.${secret}` };
  }
  if (s.prevHash && sameHash(presented, s.prevHash) && now.getTime() - s.rotatedAt.getTime() < RACE_GRACE_MS) {
    return { ok: false, reason: 'race' };
  }
  await revokeSession(store, s._id, now);
  return { ok: false, reason: 'reused' };
}

/** A usable session for an access token: exists, not revoked, not expired. */
export async function activeSession(store: Store, id: string, now = new Date()): Promise<SessionDoc | null> {
  const s = await store.sessions.findOne({ _id: id });
  return s && !s.revokedAt && s.expiresAt > now ? s : null;
}

export async function revokeSession(store: Store, id: string, now = new Date()): Promise<void> {
  await store.sessions.updateOne({ _id: id, revokedAt: null }, { $set: { revokedAt: now } });
}

/** Signs out every device of the account, optionally keeping one (the one making the request). */
export async function revokeAllSessions(store: Store, accountId: ObjectId, exceptId?: string, now = new Date()): Promise<void> {
  await store.sessions.updateMany(
    { accountId, revokedAt: null, ...(exceptId ? { _id: { $ne: exceptId } } : {}) },
    { $set: { revokedAt: now } },
  );
}

/** Touches lastUsedAt at most once a minute, so the device list shows recent activity without a write per request. */
export async function touchSession(store: Store, s: SessionDoc, now = new Date()): Promise<void> {
  if (now.getTime() - s.lastUsedAt.getTime() < 60_000) return;
  await store.sessions.updateOne({ _id: s._id }, { $set: { lastUsedAt: now } });
}
