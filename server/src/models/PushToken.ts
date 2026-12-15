import { Schema, model } from 'mongoose';

/** An Expo push token of one phone a superadmin signed in on; the token is the key, so a phone that changes hands moves to the new user. */
const pushTokenSchema = new Schema(
  {
    token: { type: String, required: true, unique: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

export const PushToken = model('PushToken', pushTokenSchema);
