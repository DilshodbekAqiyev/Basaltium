import { z } from 'zod';
import { DEFAULT_SETTINGS } from '../domain/defaults.js';
import { BRIGADE_NUMBERS, MAX_BRIGADE_NUMBER, isCoreBrigade, type BrigadeSettings, type SettingsDto } from '../domain/types.js';
import { AppError } from '../lib/http.js';
import { Entry } from '../models/Entry.js';
import { SettingsModel } from '../models/Period.js';
import { User } from '../models/User.js';

const text = z.string().trim().max(300);
const code = z.string().trim().min(1).max(3);
/** Shape only; whether the brigade is configured (and active) is checked by `assertBrigade`. */
export const brigadeNumberSchema = z.number().int().min(1, "Noto'g'ri brigada").max(MAX_BRIGADE_NUMBER, "Noto'g'ri brigada");
/** The schedule and its rotation cover the four core brigades only. */
export const coreBrigadeSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

const brigadeSchema = z.object({
  number: brigadeNumberSchema,
  name: text.min(1),
  brigadierName: text,
  code,
  // Older clients and stored documents have no flag: a brigade is active unless said otherwise.
  active: z.boolean().default(true),
});

export const settingsSchema = z.object({
  revision: z.number().int().min(0),
  brigades: z
    .array(brigadeSchema)
    .min(BRIGADE_NUMBERS.length)
    .max(MAX_BRIGADE_NUMBER)
    .refine((list) => new Set(list.map((b) => b.number)).size === list.length, 'Brigada raqamlari takrorlanmasin')
    .refine(
      (list) => BRIGADE_NUMBERS.every((n) => list.some((b) => b.number === n && b.active)),
      "1-4 brigadalar o'chirilmaydi va faol bo'lishi kerak",
    ),
  warehouse: z.object({
    rawManagerName: text,
    rawHeader: text,
    rawCode: code,
    productManagerName: text,
    productHeader: text,
    productCode: code,
  }),
  texts: z.object({
    lineName: text.min(1),
    rawApprovalDateLine: text,
    rawApproveWord: text,
    rawApproverLine: text,
    rawSignatures: z.array(text).max(2),
    productApproveWord: text,
    productApproverLine: text,
    productApproverLineRight: text,
    productSignatures: z.array(text).max(3),
    productSignaturesRight: z.array(text).max(3),
  }),
});

export type SettingsInput = z.infer<typeof settingsSchema>;
type StoredBrigade = Omit<BrigadeSettings, 'active' | 'test'> & { active?: boolean };

function normalizeBrigade(b: StoredBrigade): BrigadeSettings {
  const core = isCoreBrigade(b.number);
  return { ...b, active: core || b.active !== false, test: !core };
}

/**
 * Stored settings merged over defaults, so new fields added later always have a value.
 * Documents written before test brigades existed hold exactly the four core ones.
 */
export async function getSettings(): Promise<SettingsDto> {
  const doc = await SettingsModel.findOne({ key: 'main' }).lean();
  const stored = (doc?.data ?? {}) as Partial<{ brigades: StoredBrigade[] }> & Partial<SettingsDto>;
  const storedBrigades = (stored.brigades ?? []) as StoredBrigade[];
  const core = DEFAULT_SETTINGS.brigades.map((def) => storedBrigades.find((b) => b.number === def.number) ?? def);
  const extra = storedBrigades.filter((b) => !isCoreBrigade(b.number));
  return {
    revision: doc?.revision ?? 0,
    brigades: [...core, ...extra].map(normalizeBrigade).sort((a, b) => a.number - b.number),
    warehouse: { ...DEFAULT_SETTINGS.warehouse, ...stored.warehouse },
    texts: { ...DEFAULT_SETTINGS.texts, ...stored.texts },
  };
}

/** The same settings with only the core brigades: what every common report and total is built from. */
export function withCoreBrigades(settings: SettingsDto): SettingsDto {
  return { ...settings, brigades: settings.brigades.filter((b) => isCoreBrigade(b.number)) };
}

export async function saveSettings(input: SettingsInput): Promise<SettingsDto> {
  const current = await getSettings();
  const removed = current.brigades.filter((b) => !input.brigades.some((n) => n.number === b.number));
  for (const brigade of removed) {
    // History and accounts must keep their brigade: such a brigade can only be deactivated.
    const [hasEntries, hasUsers] = await Promise.all([Entry.exists({ brigade: brigade.number }), User.exists({ brigade: brigade.number })]);
    if (hasEntries || hasUsers) {
      throw new AppError('CONFLICT', `${brigade.name}: ma'lumot yoki foydalanuvchi bor, o'chirish o'rniga nofaol qiling`);
    }
  }
  const { revision, ...data } = input;
  const brigades = [...data.brigades].sort((a, b) => a.number - b.number);
  // Matches only the revision the admin edited (a missing field counts as 0), so a concurrent
  // save in between makes this one fail instead of silently overwriting it.
  const filter = revision === 0 ? { key: 'main', revision: { $in: [0, null] } } : { key: 'main', revision };
  try {
    const result = await SettingsModel.updateOne(filter, { $set: { data: { ...data, brigades } }, $inc: { revision: 1 } }, { upsert: revision === 0 });
    if (result.matchedCount === 0 && result.upsertedCount === 0) throw staleSettings();
  } catch (err) {
    // Two first-ever saves racing: the second upsert hits the unique key.
    if ((err as { code?: number }).code === 11000) throw staleSettings();
    throw err;
  }
  return getSettings();
}

function staleSettings(): AppError {
  return new AppError('CONFLICT', "Sozlamalar boshqa admin tomonidan o'zgartirilgan, sahifani yangilang");
}

/** Throws unless the brigade is configured (and, for writes, active). */
export async function assertBrigade(brigade: number, options: { forWrite: boolean }): Promise<BrigadeSettings> {
  const found = (await getSettings()).brigades.find((b) => b.number === brigade);
  if (!found) throw new AppError('VALIDATION', `${brigade}-brigada sozlamalarda yo'q`);
  if (options.forWrite && !found.active) throw new AppError('CONFLICT', `${found.name} nofaol`);
  return found;
}
