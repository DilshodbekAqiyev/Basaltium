// The warehouse manager's list of shift reports to approve, and his decision (the same one the Telegram buttons make).
import { Router } from 'express';
import { z } from 'zod';
import { currentUser, requirePerm } from '../lib/auth.js';
import { ok, parse } from '../lib/http.js';
import { APPROVAL_STATUSES } from '../models/ShiftApproval.js';
import { getFeatures } from '../services/features.js';
import { decideApproval, listApprovals } from '../services/shiftApproval.js';
import { objectIdSchema } from './schemas.js';

export const shiftApprovalsRouter = Router();

const listQuery = z.object({ status: z.enum(APPROVAL_STATUSES).optional() });

shiftApprovalsRouter.get('/', requirePerm('shiftApproval', 'read'), async (req, res) => {
  const { status } = parse(listQuery, req.query);
  const [features, items] = await Promise.all([getFeatures(), listApprovals({ status })]);
  ok(res, { enabled: features.shiftApproval, items });
});

const decisionBody = z.object({
  decision: z.enum(['approved', 'rejected']),
  /** The fingerprint of the figures on screen; a decision for figures that have changed since is refused. */
  digest: z.string().regex(/^[0-9a-f]{8,40}$/),
  note: z.string().trim().max(300).default(''),
});

shiftApprovalsRouter.put('/:id', requirePerm('shiftApproval', 'update'), async (req, res) => {
  const { id } = parse(z.object({ id: objectIdSchema }), req.params);
  const body = parse(decisionBody, req.body);
  ok(res, await decideApproval(id, currentUser(req), body.decision, body.digest, body.note));
});
