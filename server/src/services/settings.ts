import { z } from 'zod';
import { DEFAULT_SETTINGS } from '../domain/defaults.js';
import type { SettingsDto } from '../domain/types.js';
import { SettingsModel } from '../models/Period.js';

const text = z.string().trim().max(300);
const code = z.string().trim().min(1).max(3);
export const brigadeNumberSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

export const settingsSchema = z.object({
  brigades: z
    .array(z.object({ number: brigadeNumberSchema, name: text.min(1), brigadierName: text, code }))
    .length(4)
    .refine((list) => new Set(list.map((b) => b.number)).size === 4, 'Brigada raqamlari takrorlanmasin'),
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

/** Stored settings merged over defaults, so new fields added later always have a value. */
export async function getSettings(): Promise<SettingsDto> {
  const doc = await SettingsModel.findOne({ key: 'main' }).lean();
  const stored = (doc?.data ?? {}) as Partial<SettingsDto>;
  const brigades = DEFAULT_SETTINGS.brigades.map(
    (def) => stored.brigades?.find((b) => b.number === def.number) ?? def,
  );
  return {
    brigades: brigades.map((b) => ({ ...b })).sort((a, b) => a.number - b.number),
    warehouse: { ...DEFAULT_SETTINGS.warehouse, ...stored.warehouse },
    texts: { ...DEFAULT_SETTINGS.texts, ...stored.texts },
  };
}

export async function saveSettings(input: SettingsDto): Promise<SettingsDto> {
  const sorted = { ...input, brigades: [...input.brigades].sort((a, b) => a.number - b.number) };
  await SettingsModel.updateOne({ key: 'main' }, { $set: { data: sorted } }, { upsert: true });
  return getSettings();
}
