// The administrator's alert rules: which warnings exist, who receives each one, and its threshold. Stored as a document
// of the Settings collection (key "alerts") and cached for a few seconds, like the feature switches.
import { z } from 'zod';
import { SettingsModel } from '../models/Period.js';
import { User } from '../models/User.js';
import type { Role } from '../domain/types.js';

/** Who gets a warning: named people, or (null) everyone holding one of the rule's default roles. */
export interface AlertRule {
  enabled: boolean;
  recipients: string[] | null;
}

export interface AlertConfig {
  /** Raw material covering fewer days than `coverDays` at the month's pace. */
  lowStock: AlertRule & { coverDays: number };
  /** A shift used a raw material more than `thresholdPct` percent over its norm. */
  normDeviation: AlertRule & { thresholdPct: number };
  /** The scheduled brigade has not reported `delayMinutes` after its shift ended; goes to its brigadiers and the administrators. */
  lateShift: { enabled: boolean; delayMinutes: number };
}

export const DEFAULT_ALERTS: AlertConfig = {
  lowStock: { enabled: true, recipients: null, coverDays: 3 },
  normDeviation: { enabled: true, recipients: null, thresholdPct: 10 },
  lateShift: { enabled: true, delayMinutes: 60 },
};

/** Roles that receive a rule's warnings until the administrator picks people. */
export const DEFAULT_RECIPIENT_ROLES: Record<'lowStock' | 'normDeviation', readonly Role[]> = {
  lowStock: ['superadmin', 'director', 'warehouse'],
  normDeviation: ['superadmin', 'director'],
};

const recipients = z.array(z.string().regex(/^[0-9a-f]{24}$/)).max(100).nullable();

export const alertsSchema = z.object({
  lowStock: z.object({ enabled: z.boolean(), recipients, coverDays: z.number().min(0.5).max(30) }),
  normDeviation: z.object({ enabled: z.boolean(), recipients, thresholdPct: z.number().min(1).max(100) }),
  lateShift: z.object({ enabled: z.boolean(), delayMinutes: z.number().int().min(0).max(720) }),
});

const KEY = 'alerts';
const CACHE_TTL_MS = 5_000;

let cache: { at: number; value: AlertConfig } | null = null;

export function invalidateAlertsCache(): void {
  cache = null;
}

/** The stored rules; anything missing or malformed in an older or hand-edited document falls back to its default. */
export async function getAlerts(): Promise<AlertConfig> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  const doc = await SettingsModel.findOne({ key: KEY }).lean();
  const stored = (doc?.data ?? {}) as Partial<Record<keyof AlertConfig, object>>;
  const parsed = alertsSchema.safeParse({
    lowStock: { ...DEFAULT_ALERTS.lowStock, ...stored.lowStock },
    normDeviation: { ...DEFAULT_ALERTS.normDeviation, ...stored.normDeviation },
    lateShift: { ...DEFAULT_ALERTS.lateShift, ...stored.lateShift },
  });
  const value = parsed.success ? parsed.data : DEFAULT_ALERTS;
  cache = { at: Date.now(), value };
  return value;
}

export async function saveAlerts(input: AlertConfig): Promise<AlertConfig> {
  await SettingsModel.updateOne({ key: KEY }, { $set: { data: input }, $inc: { revision: 1 } }, { upsert: true });
  invalidateAlertsCache();
  return getAlerts();
}

/** The active people a rule's warning goes to: the named ones, else everyone holding a default role. */
export async function alertRecipients(rule: 'lowStock' | 'normDeviation') {
  const { recipients: chosen } = (await getAlerts())[rule];
  const filter = chosen === null ? { role: { $in: [...DEFAULT_RECIPIENT_ROLES[rule]] } } : { _id: { $in: chosen } };
  return User.find({ ...filter, active: true }).select('telegramChatId').lean();
}
