import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { MAX_BRIGADE_NUMBER, ROLES } from '../domain/types.js';

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    brigade: { type: Number, min: 1, max: MAX_BRIGADE_NUMBER, default: null },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
    /** Bumped on password change/reset: sessions signed with an older version are rejected. */
    tokenVersion: { type: Number, default: 0 },
    /** Telegram chat of the person (set by opening the bot link from the profile); gets reminders and may sign in with it. */
    telegramChatId: { type: String, default: null },
    /** This person's own permission changes on top of the role's: { [permissionKey]: ['read', ...] }, null = none. */
    permissions: { type: Schema.Types.Mixed, default: null },
  },
  { timestamps: true, minimize: false },
);
// One chat belongs to one user; users without Telegram (null) are not indexed.
userSchema.index({ telegramChatId: 1 }, { unique: true, partialFilterExpression: { telegramChatId: { $type: 'string' } } });

/** Failed-login counters shared by all serverless instances; MongoDB's TTL monitor deletes expired rows. */
const loginAttemptSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type UserRecord = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserRecord>;
export const User = model('User', userSchema);
export const LoginAttempt = model('LoginAttempt', loginAttemptSchema);
