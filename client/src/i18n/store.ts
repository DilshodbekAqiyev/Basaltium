// The language the user picked plus the superadmin's edits of the shipped texts, kept in one small external store.
// `t()` reads it at call time, so it works anywhere (components, helpers, API errors); `useT()` / `useLanguage()`
// only subscribe a component so it re-renders when the language or an edited text changes.
import { useSyncExternalStore } from 'react';
import { dictionaries, LANGUAGES, type Language, type MessageKey } from './messages';

export { LANGUAGES, type Language, type MessageKey };

export type MessageParams = Record<string, string | number>;
/** Edited texts per language: { ru: { "nav.home": "..." } }. A key that is absent here uses the shipped text. */
export type Overrides = Record<Language, Record<string, string>>;

export const LANGUAGE_NAMES: Record<Language, string> = { uz: "O'zbekcha", uzc: 'Ўзбекча', ru: 'Русский', en: 'English' };

/** The `lang` attribute of the page: Cyrillic Uzbek is `uz-Cyrl`, the rest are their own codes. */
const HTML_LANG: Record<Language, string> = { uz: 'uz', uzc: 'uz-Cyrl', ru: 'ru', en: 'en' };

const DEFAULT_LANGUAGE: Language = 'uz';
const LANGUAGE_STORAGE = 'basaltium.language';
const OVERRIDES_STORAGE = 'basaltium.translations';
const PLACEHOLDER = /\{(\w+)\}/g;

interface Snapshot {
  readonly language: Language;
  readonly overrides: Overrides;
}

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

function emptyOverrides(): Overrides {
  return { uz: {}, uzc: {}, ru: {}, en: {} };
}

/** Keeps only string texts under the known languages; anything else in stored or received data is dropped. */
export function normalizeOverrides(input: unknown): Overrides {
  const out = emptyOverrides();
  if (typeof input !== 'object' || input === null) return out;
  for (const language of LANGUAGES) {
    const group = (input as Record<string, unknown>)[language];
    if (typeof group !== 'object' || group === null) continue;
    for (const [key, value] of Object.entries(group)) {
      if (typeof value === 'string') out[language][key] = value;
    }
  }
  return out;
}

// Storage can be unavailable (private mode, blocked cookies): the choice then lasts for the visit only.
function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // not remembered across visits; the in-memory state still works
  }
}

function readOverrides(): Overrides {
  const raw = readStorage(OVERRIDES_STORAGE);
  if (!raw) return emptyOverrides();
  try {
    return normalizeOverrides(JSON.parse(raw));
  } catch {
    return emptyOverrides();
  }
}

function readLanguage(): Language {
  const stored = readStorage(LANGUAGE_STORAGE);
  return isLanguage(stored) ? stored : DEFAULT_LANGUAGE;
}

let snapshot: Snapshot = { language: readLanguage(), overrides: readOverrides() };
const listeners = new Set<() => void>();

function commit(next: Snapshot): void {
  snapshot = next;
  document.documentElement.lang = HTML_LANG[next.language];
  listeners.forEach((listener) => listener());
}

document.documentElement.lang = HTML_LANG[snapshot.language];

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = (): Snapshot => snapshot;

export function currentLanguage(): Language {
  return snapshot.language;
}

export function setLanguage(language: Language): void {
  if (language === snapshot.language) return;
  writeStorage(LANGUAGE_STORAGE, language);
  commit({ ...snapshot, language });
}

/** Replaces all edited texts with what the server has. Does nothing when nothing differs, to spare re-renders. */
export function setOverrides(input: unknown): void {
  const next = normalizeOverrides(input);
  if (JSON.stringify(next) === JSON.stringify(snapshot.overrides)) return;
  writeStorage(OVERRIDES_STORAGE, JSON.stringify(next));
  commit({ ...snapshot, overrides: next });
}

/** One edited text changed here (value) or went back to the shipped text (null). */
export function setOverride(language: Language, key: string, value: string | null): void {
  const group = { ...snapshot.overrides[language] };
  if (value === null) delete group[key];
  else group[key] = value;
  const next = { ...snapshot.overrides, [language]: group };
  writeStorage(OVERRIDES_STORAGE, JSON.stringify(next));
  commit({ ...snapshot, overrides: next });
}

export function hasMessage(key: string): key is MessageKey {
  return Object.hasOwn(dictionaries.uz, key);
}

/** The text that ships with the app (no edits) in a language, falling back to Uzbek. */
export function defaultText(language: Language, key: MessageKey): string {
  return dictionaries[language][key] ?? dictionaries.uz[key];
}

function interpolate(text: string, params?: MessageParams): string {
  if (!params) return text;
  return text.replace(PLACEHOLDER, (match, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : match));
}

/** Looks a text up by a key that is only known at run time (an API error's key, a label built from a prefix). */
export function translateKey(key: string, params?: MessageParams, language: Language = snapshot.language): string {
  const edited = snapshot.overrides[language][key];
  if (edited !== undefined) return interpolate(edited, params);
  if (!hasMessage(key)) return key;
  return interpolate(defaultText(language, key), params);
}

export function t(key: MessageKey, params?: MessageParams): string {
  return translateKey(key, params);
}

/** Subscribes the component to language and text changes and hands back `t`. */
export function useT(): typeof t {
  useSyncExternalStore(subscribe, getSnapshot);
  return t;
}

export function useLanguage(): { language: Language; setLanguage: typeof setLanguage } {
  const { language } = useSyncExternalStore(subscribe, getSnapshot);
  return { language, setLanguage };
}

export function useOverrides(): Overrides {
  return useSyncExternalStore(subscribe, getSnapshot).overrides;
}
