// Interface translations: the default texts ship with the client; here live the edits the superadmin makes to them.
// Reading is open (the login page needs it too); writing is for the superadmin only (app.ts mounts it behind requireSuperadmin).
import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { currentUser } from '../lib/auth.js';
import { ok, parse } from '../lib/http.js';
import { LANGUAGES, Translation, type Language } from '../models/Translation.js';
import { audit } from '../services/audit.js';

export const i18nPublicRouter = Router();
export const i18nAdminRouter = Router();

const keySchema = z.string().trim().regex(/^[A-Za-z0-9_.-]{1,120}$/, "Noto'g'ri kalit");
const langSchema = z.enum(LANGUAGES);

const editBody = z.object({
  lang: langSchema,
  key: keySchema,
  value: z.string().max(2000, "Matn 2000 belgidan oshmasin"),
});

const resetQuery = z.object({ lang: langSchema, key: keySchema });

type Overrides = Record<Language, Record<string, string>>;

/** Every edited text, grouped by language: { uz: { "nav.home": "..." }, ru: {}, en: {} }. */
i18nPublicRouter.get('/', async (_req, res) => {
  const rows = await Translation.find({}, { lang: 1, key: 1, value: 1 }).lean();
  const overrides: Overrides = { uz: {}, uzc: {}, ru: {}, en: {} };
  for (const row of rows) overrides[row.lang][row.key] = row.value;
  ok(res, { overrides });
});

/** Saves one edited text. An empty value is a reset to the default, not a stored blank. */
i18nAdminRouter.put('/', async (req, res) => {
  const body = parse(editBody, req.body);
  const user = currentUser(req);
  const value = body.value.trim();
  if (value === '') {
    await Translation.deleteOne({ lang: body.lang, key: body.key });
    await audit(user, 'reset', 'translation', { lang: body.lang, key: body.key });
    return ok(res, { lang: body.lang, key: body.key, value: null });
  }
  await Translation.updateOne(
    { lang: body.lang, key: body.key },
    { $set: { value, updatedBy: new Types.ObjectId(user.id) } },
    { upsert: true },
  );
  await audit(user, 'update', 'translation', { lang: body.lang, key: body.key });
  ok(res, { lang: body.lang, key: body.key, value });
});

/** Drops the edit: the text goes back to the default that ships with the app. */
i18nAdminRouter.delete('/', async (req, res) => {
  const query = parse(resetQuery, req.query);
  await Translation.deleteOne({ lang: query.lang, key: query.key });
  await audit(currentUser(req), 'reset', 'translation', { lang: query.lang, key: query.key });
  ok(res, { lang: query.lang, key: query.key, value: null });
});
