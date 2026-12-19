import { create } from 'zustand';
import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { t } from '@mm/core/i18n';
import { useSettings } from './store';
import { lockoutSeconds } from '@mm/core/features/settings/logic';

interface LockState {
  locked: boolean;
  failures: number;
  /** Epoch ms until which PIN entry is blocked after too many wrong tries. */
  blockedUntil: number;
  lock: () => void;
  unlock: () => void;
  fail: () => void;
}

export const useLock = create<LockState>((set, get) => ({
  locked: false,
  failures: 0,
  blockedUntil: 0,
  lock: () => set({ locked: true }),
  unlock: () => set({ locked: false, failures: 0, blockedUntil: 0 }),
  fail: () => {
    const failures = get().failures + 1;
    set({ failures, blockedUntil: Date.now() + lockoutSeconds(failures) * 1000 });
  },
}));

export function lockEnabled(): boolean {
  const v = useSettings.getState().values;
  return v.appLock === 'on' && !!v.pinHash;
}

async function hash(pin: string, salt: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}:${pin}`);
}

/** Stores a salted SHA-256 of the PIN (never the PIN itself) and turns the lock on. */
export async function setPin(pin: string): Promise<void> {
  const salt = Crypto.randomUUID();
  const s = useSettings.getState();
  await s.set('pinSalt', salt);
  await s.set('pinHash', await hash(pin, salt));
  await s.set('appLock', 'on');
}

export async function verifyPin(pin: string): Promise<boolean> {
  const v = useSettings.getState().values;
  if (!v.pinHash || !v.pinSalt) return false;
  return (await hash(pin, v.pinSalt)) === v.pinHash;
}

export async function disableLock(): Promise<void> {
  const s = useSettings.getState();
  await s.set('appLock', 'off');
  await s.set('pinHash', '');
  await s.set('pinSalt', '');
}

export async function biometricAvailable(): Promise<boolean> {
  try {
    return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  } catch {
    return false;
  }
}

/**
 * Fingerprint / face prompt. With `allowDeviceCredential` the phone's own PIN or pattern is
 * also accepted — the way back in if the app PIN is forgotten.
 */
export async function authenticate(allowDeviceCredential: boolean): Promise<boolean> {
  try {
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: t('lock.unlockPrompt'), cancelLabel: t('common.cancel'), disableDeviceFallback: !allowDeviceCredential,
    });
    return r.success;
  } catch {
    return false;
  }
}
