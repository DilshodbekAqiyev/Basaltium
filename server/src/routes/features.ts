// The administrator's switches: fingerprint / face sign-in and the warehouse manager's approval of shift reports.
import { Router } from 'express';
import { currentUser, requirePerm } from '../lib/auth.js';
import { ok, parse } from '../lib/http.js';
import { audit } from '../services/audit.js';
import { featuresSchema, getFeatures, saveFeatures } from '../services/features.js';

export const featuresRouter = Router();

// Anyone signed in may read them: the apps hide what is switched off.
featuresRouter.get('/', async (_req, res) => {
  ok(res, await getFeatures());
});

featuresRouter.put('/', requirePerm('settings', 'update'), async (req, res) => {
  const before = await getFeatures();
  const saved = await saveFeatures(parse(featuresSchema, req.body));
  await audit(currentUser(req), 'update', 'features', { before, after: saved });
  ok(res, saved);
});
