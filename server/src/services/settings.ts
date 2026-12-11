import { z } from 'zod';
import { DEFAULT_SETTINGS } from '../domain/defaults.js';
import { BRIGADE_NUMBERS, MAX_BRIGADE_NUMBER, isCoreBrigade, type BrigadeSettings, type SettingsDto } from '../domain/types.js';
import { AppError } from '../lib/http.js';
import { Entry } from '../models/Entry.js';
import { Product } from '../models/Catalog.js';
import { SettingsModel } from '../models/Period.js';
import { User } from '../models/User.js';

const text = z.string().trim().max(300);
const code = z.string().trim().min(1).max(3);
/** Shape only; whether the brigade is configured (and active) is checked by `assertBrigade`. */
export const brigadeNumberSchema = z.number().int().min(1, "Noto'g'ri brigada").max(MAX_BRIGADE_NUMBER, "Noto'g'ri brigada");
/** The schedule and its rotation cover the four core brigades only. */
export const coreBrigadeSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

const textsFields = {
  companyName: text.min(1),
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
  // Older clients and stored documents have none: the default lines are used.
  shiftHandoverSignatures: z.array(text).max(3),
  shiftChiefSignatures: z.array(text).max(5),
  receiptSignatures: z.array(text).max(5),
  attendanceSignatures: z.array(text).max(5),
  // The approval block and the title of the pay sheet (табел for pay): older documents have none, the defaults are used.
  attendanceApproval: z.array(text).max(5),
  attendancePayTitle: text,
};

/** Common texts; older clients and stored documents lack the newer fields, so those take the defaults. */
const textsSchema = z.object({
  ...textsFields,
  companyName: textsFields.companyName.default(DEFAULT_SETTINGS.texts.companyName),
  shiftHandoverSignatures: textsFields.shiftHandoverSignatures.default(DEFAULT_SETTINGS.texts.shiftHandoverSignatures),
  shiftChiefSignatures: textsFields.shiftChiefSignatures.default(DEFAULT_SETTINGS.texts.shiftChiefSignatures),
  receiptSignatures: textsFields.receiptSignatures.default(DEFAULT_SETTINGS.texts.receiptSignatures),
  attendanceSignatures: textsFields.attendanceSignatures.default(DEFAULT_SETTINGS.texts.attendanceSignatures),
  attendanceApproval: textsFields.attendanceApproval.default(DEFAULT_SETTINGS.texts.attendanceApproval),
  attendancePayTitle: textsFields.attendancePayTitle.default(DEFAULT_SETTINGS.texts.attendancePayTitle),
});

/** A brigade keeps its own texts, field by field; a field it does not have follows the common texts. No defaults here. */
const brigadeTextsSchema = z.object(textsFields).partial();

const brigadeSchema = z.object({
  number: brigadeNumberSchema,
  name: text.min(1),
  brigadierName: text,
  code,
  // Older clients and stored documents have no flag: a brigade is active unless said otherwise.
  active: z.boolean().default(true),
  // Added brigades stay out of the in-app report and dashboard until the superadmin opts in. Absent
  // (an older client): the stored value is kept, so a stale bundle cannot silently hide a brigade.
  showInReports: z.boolean().optional(),
  showInDashboard: z.boolean().optional(),
  // Per-brigade report texts; absent (an older client): the stored overrides are kept.
  texts: brigadeTextsSchema.optional(),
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
  texts: textsSchema,
});

export type SettingsInput = z.infer<typeof settingsSchema>;
type StoredBrigade = Omit<BrigadeSettings, 'active' | 'showInReports' | 'showInDashboard' | 'test'> & {
  active?: boolean;
  showInReports?: boolean;
  showInDashboard?: boolean;
};

function normalizeBrigade(b: StoredBrigade): BrigadeSettings {
  const core = isCoreBrigade(b.number);
  // Core brigades are shown unless the superadmin hid them; added ones stay hidden until shown.
  // A document saved before `showInDashboard` existed keeps the report choice for the dashboard too.
  const inReports = core ? b.showInReports !== false : b.showInReports === true;
  const inDashboard = core ? b.showInDashboard !== false : (b.showInDashboard ?? b.showInReports) === true;
  return { ...b, active: core || b.active !== false, showInReports: inReports, showInDashboard: inDashboard, test: !core };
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

/**
 * Brigades whose figures are public inside the app: the core four plus added brigades shown in
 * reports. Their brigadiers see common pages and each other's shifts (read-only); a hidden added
 * brigade is sandboxed both ways.
 */
export function openBrigades(settings: SettingsDto): Set<number> {
  return new Set(settings.brigades.filter((b) => isCoreBrigade(b.number) || b.showInReports || b.showInDashboard).map((b) => b.number));
}

/** A brigadier of a hidden added brigade: no common pages, own shifts only, new grades test-only. */
export async function isSandboxedBrigadier(user: { role: string; brigade: number | null }): Promise<boolean> {
  if (user.role !== 'brigadier' || isCoreBrigade(user.brigade)) return false;
  return !openBrigades(await getSettings()).has(user.brigade ?? 0);
}

/** The common texts with the brigade's own texts on top; only fields the brigade does not have follow the common ones. */
export function textsForBrigade(settings: SettingsDto, brigade: number | undefined): SettingsDto['texts'] {
  const overrides = settings.brigades.find((b) => b.number === brigade)?.texts ?? {};
  const merged: Record<string, string | string[]> = { ...settings.texts };
  for (const [key, value] of Object.entries(overrides)) {
    if (typeof value === 'string' || Array.isArray(value)) merged[key] = value;
  }
  return merged as unknown as SettingsDto['texts'];
}

export type ExtraSection = 'report' | 'dashboard';

/** Added brigades the superadmin chose to show in the in-app report or dashboard (never in Excel). */
export function visibleExtraBrigades(settings: SettingsDto, section: ExtraSection): BrigadeSettings[] {
  const flag = section === 'report' ? 'showInReports' : 'showInDashboard';
  return settings.brigades.filter((b) => !isCoreBrigade(b.number) && b[flag]);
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
      throw new AppError('CONFLICT', `${brigade.name}: ma'lumot yoki foydalanuvchi bor, o'chirish o'rniga nofaol qiling`).withKey('srv.set.inUse', { name: brigade.name });
    }
  }
  const { revision, ...data } = input;
  const storedFlag = (n: number, flag: 'showInReports' | 'showInDashboard') => current.brigades.find((b) => b.number === n)?.[flag] ?? isCoreBrigade(n);
  const brigades = [...data.brigades]
    .sort((a, b) => a.number - b.number)
    .map((b) => ({
      ...b,
      showInReports: b.showInReports ?? storedFlag(b.number, 'showInReports'),
      showInDashboard: b.showInDashboard ?? storedFlag(b.number, 'showInDashboard'),
      texts: b.texts ?? current.brigades.find((c) => c.number === b.number)?.texts ?? {},
    }));
  // Before the write: a failure here leaves the brigade hidden rather than shown with test-only grades.
  await promoteGradesOfShownBrigades(current, brigades);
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

/**
 * A brigade switched from hidden to shown makes its test-only grades ordinary, so the grades its
 * entries use appear for everyone. Switching back hides the brigade's figures but not the grades.
 */
async function promoteGradesOfShownBrigades(before: SettingsDto, after: { number: number; showInReports: boolean; showInDashboard: boolean }[]): Promise<void> {
  const wasShown = new Set(before.brigades.filter((b) => b.showInReports || b.showInDashboard).map((b) => b.number));
  const nowShown = after
    .filter((b) => !isCoreBrigade(b.number) && (b.showInReports || b.showInDashboard) && !wasShown.has(b.number))
    .map((b) => b.number);
  if (nowShown.length === 0) return;
  const itemIds = await Entry.distinct('item', { kind: 'product_out', brigade: { $in: nowShown } });
  if (itemIds.length) await Product.updateMany({ _id: { $in: itemIds }, testOnly: true }, { $set: { testOnly: false } });
}

function staleSettings(): AppError {
  return new AppError('CONFLICT', "Sozlamalar boshqa admin tomonidan o'zgartirilgan, sahifani yangilang").withKey('srv.set.conflict');
}

/** Throws unless the brigade is configured (and, for writes, active). */
export async function assertBrigade(brigade: number, options: { forWrite: boolean }): Promise<BrigadeSettings> {
  const found = (await getSettings()).brigades.find((b) => b.number === brigade);
  if (!found) throw new AppError('VALIDATION', `${brigade}-brigada sozlamalarda yo'q`).withKey('srv.set.noBrigade', { brigade });
  if (options.forWrite && !found.active) throw new AppError('CONFLICT', `${found.name} nofaol`).withKey('srv.set.inactive', { name: found.name });
  return found;
}
