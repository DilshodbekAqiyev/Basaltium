// Fingerprint / face sign-in of the mobile app. The phone proves who it is with a random secret that only the biometric check
// of the phone opens; the server stores a hash of it per phone. Whether a person may use it is decided at every sign-in by
// two things the administrator controls: the global switch (services/features.ts) and the `biometric` grant of the permission grid.
import { createHash, randomBytes } from 'node:crypto';
import { can } from '../domain/permissionRegistry.js';
import type { Role } from '../domain/types.js';
import { AppError } from '../lib/http.js';
import { BiometricDevice } from '../models/BiometricDevice.js';
import { User } from '../models/User.js';
import { getFeatures } from './features.js';
import { grantsForUser } from './permissionStore.js';

/** A person's phones; the oldest is dropped when one more is added. */
export const MAX_DEVICES = 5;

const digest = (secret: string): string => createHash('sha256').update(secret).digest('hex');

export interface BiometricStatus {
  /** The administrator's global switch. */
  enabled: boolean;
  /** This person may use it (the global switch is on and the permission grid allows it). */
  allowed: boolean;
}

export async function biometricStatus(user: { role: Role; permissions?: unknown }): Promise<BiometricStatus> {
  const [features, perms] = await Promise.all([getFeatures(), grantsForUser(user)]);
  return { enabled: features.biometricEnabled, allowed: features.biometricEnabled && can({ role: user.role, perms }, 'biometric', 'update') };
}

export async function enrollDevice(userId: string, label: string): Promise<string> {
  const secret = randomBytes(32).toString('base64url');
  await BiometricDevice.create({ user: userId, hash: digest(secret), label: label.slice(0, 80) });
  const devices = await BiometricDevice.find({ user: userId }).sort({ createdAt: -1 }).select('_id').lean();
  const stale = devices.slice(MAX_DEVICES).map((d) => d._id);
  if (stale.length > 0) await BiometricDevice.deleteMany({ _id: { $in: stale } });
  return secret;
}

/** Turns biometric sign-in off on one phone (its secret) or on every phone of the person. */
export async function revokeDevices(userId: string, secret?: string): Promise<number> {
  const result = await BiometricDevice.deleteMany(secret ? { user: userId, hash: digest(secret) } : { user: userId });
  return result.deletedCount;
}

export async function deviceCount(userId: string): Promise<number> {
  return BiometricDevice.countDocuments({ user: userId });
}

/**
 * The person a phone's secret belongs to, when he may still use biometric sign-in; null for an unknown secret.
 * Throws when the secret is real but the administrator has since switched the feature off for him (or for everyone).
 */
export async function userOfDevice(secret: string) {
  const device = await BiometricDevice.findOneAndUpdate({ hash: digest(secret) }, { $set: { lastUsedAt: new Date() } }).lean();
  if (!device) return null;
  const user = await User.findById(device.user);
  if (!user || !user.active) return null;
  if (!(await biometricStatus(user)).allowed) {
    throw new AppError('FORBIDDEN', 'Biometrik kirish o‘chirilgan: parol bilan kiring').withKey('err.biometricOff');
  }
  return user;
}
