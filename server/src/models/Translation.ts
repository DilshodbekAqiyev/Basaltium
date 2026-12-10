import { Schema, model, type InferSchemaType } from 'mongoose';

/** The interface languages. The default texts live in the client; this collection only holds the superadmin's edits. */
export const LANGUAGES = ['uz', 'uzc', 'ru', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

/** One edited text: `key` is the dotted id from the client's dictionaries (e.g. "nav.home"). */
const translationSchema = new Schema(
  {
    lang: { type: String, enum: LANGUAGES, required: true },
    key: { type: String, required: true, trim: true, maxlength: 120 },
    value: { type: String, required: true, maxlength: 2000 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

translationSchema.index({ lang: 1, key: 1 }, { unique: true });

export type TranslationRecord = InferSchemaType<typeof translationSchema>;
export const Translation = model('Translation', translationSchema);
