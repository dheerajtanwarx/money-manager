import { en, type Strings } from './en';

const bundles: Record<string, Strings> = { en };
let active: Strings = en;

export function setLanguage(lang: string): void {
  active = bundles[lang] ?? en;
}

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = { [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>> }[keyof T];
export type StringKey = Paths<Strings>;

/** Translate a dotted key, e.g. t('dashboard.todayTitle'). `{name}` placeholders are filled from vars. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let node: unknown = active;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)?.[part];
  let s = typeof node === 'string' ? node : key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
