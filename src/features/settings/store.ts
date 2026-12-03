import { create } from 'zustand';
import { getDb } from '../../db/client';
import { DEFAULT_SETTINGS } from '../../db/defaults';

interface SettingsState {
  values: Record<string, string>;
  loaded: boolean;
  load: () => Promise<void>;
  set: (key: string, value: string) => Promise<void>;
}

export const useSettings = create<SettingsState>((set, get) => ({
  values: { ...DEFAULT_SETTINGS },
  loaded: false,
  load: async () => {
    const db = await getDb();
    const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
    const values = { ...DEFAULT_SETTINGS };
    for (const r of rows) values[r.key] = r.value;
    set({ values, loaded: true });
  },
  set: async (key, value) => {
    const db = await getDb();
    await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
    set({ values: { ...get().values, [key]: value } });
  },
}));

export function settingNumber(values: Record<string, string>, key: string): number {
  const n = Number(values[key] ?? DEFAULT_SETTINGS[key]);
  return Number.isFinite(n) ? n : 0;
}
