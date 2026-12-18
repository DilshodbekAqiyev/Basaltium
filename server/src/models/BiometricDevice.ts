import { Schema, model } from 'mongoose';

/**
 * A phone on which a person turned on fingerprint / face sign-in. The phone keeps a random secret in its protected storage
 * (opened only by the biometric check); the server keeps just its SHA-256, so a stolen database cannot sign anyone in.
 */
const deviceSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    hash: { type: String, required: true, unique: true },
    label: { type: String, default: '', trim: true, maxlength: 80 },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const BiometricDevice = model('BiometricDevice', deviceSchema);
