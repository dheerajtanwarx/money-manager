import dayjs from 'dayjs';
import 'dayjs/locale/hi.js';
import { en, type Strings } from './en.ts';
import { hi } from './hi.ts';

export type Language = 'en' | 'hi';
export const LANGUAGES: readonly { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
];

const bundles: Record<Language, Strings> = { en, hi };
let active: Strings = en;
let current: Language = 'en';

/** Switches every string, month name and "2 days ago" text. Unknown codes fall back to English. */
export function setLanguage(lang: string): void {
  current = lang === 'hi' ? 'hi' : 'en';
  active = bundles[current];
  dayjs.locale(current);
}

export function getLanguage(): Language {
  return current;
}

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = { [K in keyof T]: T[K] extends string ? K : Join<K, Paths<T[K]>> }[keyof T];
export type StringKey = Paths<Strings>;

function lookup(bundle: Strings, key: string): string | undefined {
  let node: unknown = bundle;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)?.[part];
  return typeof node === 'string' ? node : undefined;
}

/** Translate a dotted key, e.g. t('dashboard.todayTitle'). `{name}` placeholders are filled from vars. */
export function t(key: StringKey, vars?: Record<string, string | number>): string {
  let s = lookup(active, key) ?? lookup(en, key) ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Built-in category names are stored in English; show them in the chosen language. Names the user typed stay as they are. */
export function catName(name: string | null | undefined): string {
  if (!name) return '';
  return (active.categoryNames as Record<string, string>)[name] ?? name;
}
