import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { BRIGADE_NUMBERS, ROLES } from '../domain/types.js';

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    fullName: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    brigade: { type: Number, enum: [...BRIGADE_NUMBERS, null], default: null },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export type UserRecord = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserRecord>;
export const User = model('User', userSchema);
