import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { AppError, notFound, ok, parse } from '../lib/http.js';
import { currentUser, hashPassword } from '../lib/auth.js';
import { audit } from '../services/audit.js';
import { assertBrigade } from '../services/settings.js';
import { ROLES } from '../domain/types.js';
import { brigadeNumberSchema, objectIdSchema, passwordSchema, usernameSchema } from './schemas.js';
import { userToDto } from './auth.js';

export const usersRouter = Router();

const roleSchema = z.enum(ROLES);

const createSchema = z
  .object({
    username: usernameSchema,
    fullName: z.string().trim().min(2).max(120),
    password: passwordSchema,
    role: roleSchema,
    brigade: brigadeNumberSchema.nullable().default(null),
  })
  .refine((u) => u.role !== 'brigadier' || u.brigade !== null, { message: 'Brigadirga brigada tanlang', path: ['brigade'] });

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  role: roleSchema.optional(),
  brigade: brigadeNumberSchema.nullable().optional(),
  active: z.boolean().optional(),
  password: passwordSchema.optional(),
});

usersRouter.get('/', async (_req, res) => {
  const users = await User.find().sort({ role: -1, brigade: 1, username: 1 }).lean();
  ok(res, users.map(userToDto));
});

usersRouter.post('/', async (req, res) => {
  const body = parse(createSchema, req.body);
  if (await User.exists({ username: body.username })) throw new AppError('CONFLICT', 'Bu login band').withKey('srv.usr.loginTaken');
  if (body.role === 'brigadier' && body.brigade !== null) await assertBrigade(body.brigade, { forWrite: true });
  const user = await User.create({
    username: body.username,
    fullName: body.fullName,
    role: body.role,
    brigade: body.role === 'brigadier' ? body.brigade : null,
    passwordHash: await hashPassword(body.password),
  });
  await audit(currentUser(req), 'create', 'user', { userId: String(user._id), username: user.username, role: user.role, brigade: user.brigade });
  ok(res, userToDto(user), 201);
});

usersRouter.patch('/:id', async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const body = parse(updateSchema, req.body);
  const session = currentUser(req);
  const user = await User.findById(id);
  if (!user) throw notFound('Foydalanuvchi', 'srv.nf.user');
  if (id === session.id && (body.active === false || (body.role && body.role !== 'superadmin'))) {
    throw new AppError('CONFLICT', "O'zingizni o'chira yoki rolingizni pasaytira olmaysiz").withKey('srv.usr.selfDemote');
  }
  if (body.fullName !== undefined) user.fullName = body.fullName;
  if (body.role !== undefined) user.role = body.role;
  if (body.brigade !== undefined && body.brigade !== null && body.brigade !== user.brigade) {
    await assertBrigade(body.brigade, { forWrite: true });
  }
  if (body.brigade !== undefined) user.brigade = body.brigade;
  if (body.active !== undefined) user.active = body.active;
  if (user.role !== 'brigadier') user.brigade = null;
  if (user.role === 'brigadier' && user.brigade === null) throw new AppError('VALIDATION', 'Brigadirga brigada tanlang').withKey('srv.usr.brigadeRequired');
  if (body.password) {
    user.passwordHash = await hashPassword(body.password);
    user.tokenVersion = (user.tokenVersion ?? 0) + 1; // reset revokes the user's existing sessions
  }  await user.save();
  const { password: _omit, ...changes } = body;
  await audit(session, 'update', 'user', { userId: id, username: user.username, changes, passwordReset: Boolean(body.password) });
  ok(res, userToDto(user));
});

usersRouter.delete('/:id', async (req, res) => {
  const id = parse(objectIdSchema, req.params.id);
  const session = currentUser(req);
  if (id === session.id) throw new AppError('CONFLICT', "O'zingizni o'chira olmaysiz").withKey('srv.usr.selfDelete');
  const user = await User.findByIdAndDelete(id);
  if (!user) throw notFound('Foydalanuvchi', 'srv.nf.user');
  await audit(session, 'delete', 'user', { userId: id, username: user.username });
  ok(res, {});
});
