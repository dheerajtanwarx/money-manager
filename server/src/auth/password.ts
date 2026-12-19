import { hash, verify } from '@node-rs/argon2';

/**
 * argon2id (the library default) with OWASP-recommended cost: 19 MiB memory, 2 passes.
 * Parameters are stored inside the hash, so they can be raised later without breaking old hashes.
 */
const OPTS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try { return await verify(passwordHash, password); } catch { return false; }
}

/** Verified against when the email is unknown, so a failed login takes the same time either way. */
let dummy: Promise<string> | null = null;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummy ??= hashPassword('dummy-password-for-timing');
  await verifyPassword(await dummy, password);
}
