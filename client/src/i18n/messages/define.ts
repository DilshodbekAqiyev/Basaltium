/** The interface languages; Uzbek is the source language and the fallback for any missing text. */
export const LANGUAGES = ['uz', 'uzc', 'ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
/** The languages whose texts are written by hand; Uzbek in Cyrillic (`uzc`) is derived from Uzbek in Latin. */
export type SourceLanguage = Exclude<Language, 'uzc'>;

/**
 * One area of the app's texts (login, navigation, ...). The Uzbek object names the keys; the Russian and English
 * objects must carry exactly the same keys, so a missing translation fails the typecheck instead of showing up blank.
 */
export function defineArea<T extends Record<string, string>>(
  uz: T,
  ru: Record<keyof T, string>,
  en: Record<keyof T, string>,
): { uz: T; ru: Record<keyof T, string>; en: Record<keyof T, string> } {
  return { uz, ru, en };
}
