import { Schema, model } from 'mongoose';

/** How long a notification is kept; MongoDB's TTL monitor deletes older ones, so the collection never grows without bound. */
export const NOTIFICATION_TTL_DAYS = 30;

/** One in-app notification for one person: what changed, who changed it, and whether the recipient has read it. */
const notificationSchema = new Schema({
  recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  body: { type: String, default: '' },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  actor: { type: String, default: '' },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, expires: NOTIFICATION_TTL_DAYS * 86_400 },
});
notificationSchema.index({ recipient: 1, createdAt: -1 });

export const Notification = model('Notification', notificationSchema);
