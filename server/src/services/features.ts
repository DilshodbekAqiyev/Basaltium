// Two administrator switches that are not part of the plant's report settings: whether fingerprint / face sign-in exists
// at all, and whether the warehouse manager must approve a shift's production before it counts. Stored as a second
// document of the Settings collection; read often, so cached for a few seconds like the permission grid.
import { z } from 'zod';
import { SettingsModel } from '../models/Period.js';

export interface Features {
  /** Fingerprint / face sign-in in the mobile app; off = nobody can use it, whatever the permission grid says. */
  biometricEnabled: boolean;
  /** The warehouse manager approves each shift's products; until then they stay out of the stock and the monthly report. */
  shiftApproval: boolean;
}

export const DEFAULT_FEATURES: Features = { biometricEnabled: true, shiftApproval: false };

export const featuresSchema = z.object({ biometricEnabled: z.boolean(), shiftApproval: z.boolean() });

const KEY = 'features';
const CACHE_TTL_MS = 5_000;

let cache: { at: number; value: Features } | null = null;

export function invalidateFeaturesCache(): void {
  cache = null;
}

export async function getFeatures(): Promise<Features> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  const doc = await SettingsModel.findOne({ key: KEY }).lean();
  const stored = (doc?.data ?? {}) as Partial<Features>;
  const value: Features = {
    biometricEnabled: typeof stored.biometricEnabled === 'boolean' ? stored.biometricEnabled : DEFAULT_FEATURES.biometricEnabled,
    shiftApproval: typeof stored.shiftApproval === 'boolean' ? stored.shiftApproval : DEFAULT_FEATURES.shiftApproval,
  };
  cache = { at: Date.now(), value };
  return value;
}

export async function saveFeatures(input: Features): Promise<Features> {
  await SettingsModel.updateOne({ key: KEY }, { $set: { data: input }, $inc: { revision: 1 } }, { upsert: true });
  invalidateFeaturesCache();
  return getFeatures();
}
