import { common } from './common';
import { LANGUAGES, type Language } from './define';
import { dashboard } from './dashboard';
import { layout } from './layout';
import { report } from './report';
import { shift } from './shift';
import { translations } from './translations';

export { LANGUAGES, type Language };

/** Every area of the app's texts; a new area is added here and nowhere else. */
const areas = [common, layout, dashboard, shift, report, translations] as const;

type AreaKeys<A> = A extends { uz: infer U } ? keyof U : never;
export type MessageKey = AreaKeys<(typeof areas)[number]>;
export type Dictionary = Record<MessageKey, string>;

function merge(language: Language): Dictionary {
  return Object.assign({}, ...areas.map((area) => area[language])) as Dictionary;
}

/** The texts that ship with the app, per language. The superadmin's edits live apart (see store.ts). */
export const dictionaries: Record<Language, Dictionary> = {
  uz: merge('uz'),
  ru: merge('ru'),
  en: merge('en'),
};

export const MESSAGE_KEYS = Object.keys(dictionaries.uz) as MessageKey[];
