// The language of the app (uz, uzc, ru, en): kept in one small external store, `t()` reads it at call time and
// `useT()` re-renders the component when the language changes. The texts are the web app's own (see src/shared).
import { getLocales } from 'expo-localization';
import { useSyncExternalStore } from 'react';
import { dictionaries, LANGUAGES, type Language, type MessageKey } from '@/i18n/messages';
import { getItem, setItem } from '@/lib/storage';

export { LANGUAGES, type Language, type MessageKey };
export type MessageParams = Record<string, string | number>;

export const LANGUAGE_NAMES: Record<Language, string> = { uz: "O'zbekcha", uzc: 'Ўзбекча', ru: 'Русский', en: 'English' };

const STORAGE_KEY = 'basaltium.language';
const PLACEHOLDER = /\{(\w+)\}/g;

function deviceLanguage(): Language {
  const code = getLocales()[0]?.languageCode;
  if (code === 'ru') return 'ru';
  if (code === 'en') return 'en';
  return 'uz';
}

let current: Language = deviceLanguage();
const listeners = new Set<() => void>();

const isLanguage = (value: unknown): value is Language => typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);

/** Applies the language saved on this phone (the device language until one was picked). */
export async function loadLanguage(): Promise<void> {
  const saved = await getItem(STORAGE_KEY);
  if (isLanguage(saved) && saved !== current) {
    current = saved;
    listeners.forEach((l) => l());
  }
}

export function setLanguage(language: Language): void {
  if (language === current) return;
  current = language;
  void setItem(STORAGE_KEY, language);
  listeners.forEach((l) => l());
}

export function getLanguage(): Language {
  return current;
}

export function hasMessage(key: string): key is MessageKey {
  return key in dictionaries.uz;
}

function fill(text: string, params?: MessageParams): string {
  return params ? text.replace(PLACEHOLDER, (whole, name: string) => (name in params ? String(params[name]) : whole)) : text;
}

/** The text of a key in the current language; Uzbek (the source language) when the language lacks it. */
export function translateKey(key: string, params?: MessageParams): string {
  const dictionary = dictionaries[current] as Record<string, string>;
  const source = dictionaries.uz as Record<string, string>;
  return fill(dictionary[key] ?? source[key] ?? key, params);
}

export function t(key: MessageKey, params?: MessageParams): string {
  return translateKey(key, params);
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The translate function of the current language; the component re-renders when the language changes. */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, getLanguage, getLanguage);
  return t;
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}
