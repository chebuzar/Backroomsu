import en from './locales/en.json';
import uk from './locales/uk.json';
import de from './locales/de.json';
import type { Lang } from '../save/save';

export type Dict = Record<string, string>;
export const LANGS: Lang[] = ['uk', 'en', 'de'];
export const DICTS: Record<Lang, Dict> = { en, uk, de };
/** Language names are shown in their own language, so they are not translated. */
export const LANG_NAMES: Record<Lang, string> = { uk: 'Українська', en: 'English', de: 'Deutsch' };

/** Picks the best supported language from the browser's preference list. */
export function detectLanguage(prefs: readonly string[]): Lang {
  for (const p of prefs) {
    const code = p.toLowerCase().split('-')[0];
    if (code === 'uk') return 'uk';
    if (code === 'de') return 'de';
    if (code === 'en') return 'en';
  }
  return 'en';
}

let current: Lang = 'en';
const listeners = new Set<() => void>();

export function setLanguage(lang: Lang): void {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  for (const l of listeners) l();
}

export const getLanguage = (): Lang => current;

export function onLanguageChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Translates `key`, replacing `{name}` placeholders. Falls back to English, then the key. */
export function t(key: string, params?: Record<string, string | number>): string {
  let s = DICTS[current][key] ?? DICTS.en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
