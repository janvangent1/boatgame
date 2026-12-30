import { en, type I18nKey } from './en';
import { nl } from './nl';
import { fr } from './fr';

export type Lang = 'en' | 'nl' | 'fr';
export type { I18nKey };

const TABLES: Record<Lang, Record<I18nKey, string>> = { en, nl, fr };

let current: Lang = 'en';
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  if (lang !== 'en' && lang !== 'nl' && lang !== 'fr') lang = 'en';
  if (current === lang) return;
  current = lang;
  document.documentElement.lang = lang;
  for (const fn of listeners) fn();
}

export function onLangChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key: I18nKey, vars?: Record<string, string | number>): string {
  let s = TABLES[current][key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  }
  return s;
}

export function modeName(id: string): string {
  return t(`mode_${id}_name` as I18nKey);
}

export function modeDesc(id: string): string {
  return t(`mode_${id}_desc` as I18nKey);
}

export function diffName(id: string): string {
  return t(`diff_${id}_name` as I18nKey);
}

export function diffDesc(id: string): string {
  return t(`diff_${id}_desc` as I18nKey);
}

export function boatName(id: string): string {
  return t(`boat_${id}_name` as I18nKey);
}

export function boatDesc(id: string): string {
  return t(`boat_${id}_desc` as I18nKey);
}

export const LANGS: { id: Lang; labelKey: I18nKey }[] = [
  { id: 'en', labelKey: 'langEn' },
  { id: 'nl', labelKey: 'langNl' },
  { id: 'fr', labelKey: 'langFr' },
];
