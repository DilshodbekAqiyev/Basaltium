import { alerts } from './alerts';
import { offline } from './offline';
import { operations } from './operations';
import { approvals } from './approvals';
import { common } from './common';
import { toCyrillic } from '../translit';
import { LANGUAGES, type Language, type SourceLanguage } from './define';
import { dashboard } from './dashboard';
import { layout } from './layout';
import { report } from './report';
import { sales } from './sales';
import { shift } from './shift';
import { attendance } from './attendance';
import { catalog } from './catalog';
import { insights } from './insights';
import { serverErrors } from './serverErrors';
import { settings } from './settings';
import { users } from './users';
import { permissions } from './permissions';
import { spares } from './spares';
import { translations } from './translations';
import { uzcFixes } from './uzcFixes';
import { warehouse } from './warehouse';

export { LANGUAGES, type Language };

/** Every area of the app's texts; a new area is added here and nowhere else. */
const areas = [common, layout, dashboard, shift, report, warehouse, sales, spares, attendance, users, permissions, settings, catalog, serverErrors, insights, translations, approvals, alerts, operations, offline] as const;

type AreaKeys<A> = A extends { uz: infer U } ? keyof U : never;
export type MessageKey = AreaKeys<(typeof areas)[number]>;
export type Dictionary = Record<MessageKey, string>;

function merge(language: SourceLanguage): Dictionary {
  return Object.assign({}, ...areas.map((area) => area[language])) as Dictionary;
}

/** Uzbek in Cyrillic: every Uzbek (Latin) text written in Cyrillic, except those fixed by hand in uzcFixes. */
function cyrillicOf(uz: Dictionary): Dictionary {
  return Object.fromEntries(Object.entries(uz).map(([key, text]) => [key, uzcFixes[key] ?? toCyrillic(text)])) as Dictionary;
}

const uzbek = merge('uz');

/** The texts that ship with the app, per language. The superadmin's edits live apart (see store.ts). */
export const dictionaries: Record<Language, Dictionary> = {
  uz: uzbek,
  uzc: cyrillicOf(uzbek),
  ru: merge('ru'),
  en: merge('en'),
};

export const MESSAGE_KEYS = Object.keys(dictionaries.uz) as MessageKey[];
