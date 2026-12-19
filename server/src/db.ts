import { MongoClient, type Collection, type Db, type ObjectId } from 'mongodb';

export interface AccountDoc {
  _id: ObjectId;
  /** Lower-cased, trimmed. Unique. */
  email: string;
  passwordHash: string;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  passwordChangedAt: Date;
  /** Sync: last reserved change number, last committed (visible to pull), highest app schema seen. */
  seqNext?: number;
  seq?: number;
  syncSchema?: number;
}

export type Platform = 'android' | 'web';

/** One per signed-in device or browser. The refresh token is `<_id>.<secret>`; only sha256(secret) is stored. */
export interface SessionDoc {
  _id: string;
  accountId: ObjectId;
  platform: Platform;
  deviceId: string | null;
  deviceName: string | null;
  refreshHash: string;
  /** Hash of the token this one replaced, to tell a harmless double-refresh from a stolen token. */
  prevHash: string | null;
  rotatedAt: Date;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export type EmailTokenKind = 'verify' | 'reset';

/** Single-use links sent by email. `_id` is sha256 of the token in the link. */
export interface EmailTokenDoc {
  _id: string;
  accountId: ObjectId;
  kind: EmailTokenKind;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * One document per synced row of every table (docs/architecture.md §4). `seq` orders changes per
 * account for pull; `hlc`/`dev` decide which version wins. `d` is absent for deleted rows (tombstones).
 */
export interface RecordDoc {
  _id: string;
  a: ObjectId;
  t: string;
  id: string;
  d?: Record<string, string | number | null>;
  del: boolean;
  hlc: number;
  dev: string;
  seq: number;
  at: Date;
}

export interface Store {
  client: MongoClient;
  db: Db;
  accounts: Collection<AccountDoc>;
  sessions: Collection<SessionDoc>;
  emailTokens: Collection<EmailTokenDoc>;
  records: Collection<RecordDoc>;
  close(): Promise<void>;
}

export async function connect(uri: string, dbName: string): Promise<Store> {
  const client = new MongoClient(uri, { appName: 'money-manager-api' });
  await client.connect();
  const db = client.db(dbName);
  const store: Store = {
    client,
    db,
    accounts: db.collection<AccountDoc>('accounts'),
    sessions: db.collection<SessionDoc>('sessions'),
    emailTokens: db.collection<EmailTokenDoc>('email_tokens'),
    records: db.collection<RecordDoc>('records'),
    close: () => client.close(),
  };
  await ensureIndexes(store);
  return store;
}

async function ensureIndexes(s: Store): Promise<void> {
  await Promise.all([
    s.accounts.createIndex({ email: 1 }, { unique: true }),
    s.sessions.createIndex({ accountId: 1 }),
    // MongoDB removes sessions and email links by itself once they expire.
    s.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    s.emailTokens.createIndex({ accountId: 1, kind: 1 }),
    s.emailTokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    s.records.createIndex({ a: 1, seq: 1 }, { unique: true }),
    s.records.createIndex({ a: 1, del: 1 }),
  ]);
}
