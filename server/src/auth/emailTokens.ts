import type { ObjectId } from 'mongodb';
import type { EmailTokenKind, Store } from '../db.ts';
import { randomToken, sha256 } from '../lib/crypto.ts';

const TTL_MS: Record<EmailTokenKind, number> = { verify: 48 * 3600 * 1000, reset: 3600 * 1000 };

/** Creates a single-use link token, replacing any earlier one of the same kind. Returns the raw token (only ever sent by email). */
export async function issueEmailToken(store: Store, accountId: ObjectId, kind: EmailTokenKind, now = new Date()): Promise<string> {
  const token = randomToken(32);
  await store.emailTokens.deleteMany({ accountId, kind });
  await store.emailTokens.insertOne({ _id: sha256(token), accountId, kind, createdAt: now, expiresAt: new Date(now.getTime() + TTL_MS[kind]) });
  return token;
}

/** Uses up a token. Returns its account, or null if unknown, expired, already used or of another kind. */
export async function consumeEmailToken(store: Store, token: string, kind: EmailTokenKind, now = new Date()): Promise<ObjectId | null> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return null;
  const doc = await store.emailTokens.findOneAndDelete({ _id: sha256(token), kind, expiresAt: { $gt: now } });
  return doc?.accountId ?? null;
}
