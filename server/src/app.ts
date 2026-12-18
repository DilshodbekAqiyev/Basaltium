import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { connectDb } from './db.js';
import { AppError, errorHandler, ok } from './lib/http.js';
import { denySandboxedBrigadier, readGuard, requireAuth, requirePerm } from './lib/auth.js';
import { ensureBootstrap } from './services/bootstrap.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { permissionsRouter } from './routes/permissions.js';
import { catalogRouter } from './routes/catalog.js';
import { settingsRouter, auditRouter } from './routes/admin.js';
import { shiftsRouter } from './routes/shifts.js';
import { salesRouter } from './routes/sales.js';
import { sparesRouter } from './routes/spares.js';
import { i18nAdminRouter, i18nPublicRouter } from './routes/i18n.js';
import { periodsRouter, reportsRouter, warehouseRouter } from './routes/warehouse.js';
import { receiptsRouter } from './routes/receipts.js';
import { attendanceRouter } from './routes/attendance.js';
import { telegramPublicRouter, telegramRouter } from './routes/telegram.js';
import { notificationsRouter } from './routes/notifications.js';
import { shiftApprovalsRouter } from './routes/shiftApprovals.js';
import { featuresRouter } from './routes/features.js';
import { alertsRouter } from './routes/alerts.js';
import { planRouter } from './routes/plan.js';
import { downtimeRouter } from './routes/downtime.js';
import { scrapRouter } from './routes/scrap.js';
import { debtsRouter } from './routes/debts.js';
import { checkLateShiftsSoon } from './services/lateShift.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * CSRF hardening on top of SameSite=Lax cookies: state-changing calls must declare JSON
 * (HTML forms cannot) and must not come from another site when the browser says so.
 */
function csrfGuard(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATING.has(req.method)) return next();
  if (req.headers['sec-fetch-site'] === 'cross-site') throw new AppError('FORBIDDEN', "Boshqa saytdan so'rov taqiqlangan").withKey('err.crossSite');
  const hasBody = Boolean(req.headers['transfer-encoding']) || Number(req.headers['content-length'] ?? 0) > 0;
  if (hasBody && !req.is('application/json')) throw new AppError('VALIDATION', "So'rov JSON formatida bo'lishi kerak").withKey('err.jsonOnly');
  next();
}

async function withDatabase(_req: Request, _res: Response, next: NextFunction): Promise<void> {
  await connectDb();
  await ensureBootstrap();
  next();
}

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfGuard);

  const api = express.Router();
  api.get('/health', (_req, res) => ok(res, { status: 'ok', time: new Date().toISOString() }));
  api.use(withDatabase);
  api.use('/auth', authRouter);
  // The webhook and the cron have no session: each proves itself with a secret instead.
  api.use('/telegram', telegramPublicRouter);
  // The edited interface texts are read before sign-in too (the login page is translated); only GET lives here.
  api.use('/i18n', i18nPublicRouter);
  api.use(requireAuth);
  // A late shift report is chased between the crons, at the administrator's delay: any signed-in use of the app
  // triggers the check, which runs at most every few minutes and never fails the request.
  api.use((_req, _res, next) => {
    void checkLateShiftsSoon().finally(next);
  });
  // Who may open or change what is decided by the permission grid (domain/permissionRegistry.ts): the guards below
  // check the grant of the area, the routes check the exact action and the facts of the entry (brigade, locked month).
  api.use('/users', requirePerm('users'), usersRouter);
  api.use('/permissions', permissionsRouter);
  api.use('/i18n', requirePerm('translations'), i18nAdminRouter);
  api.use('/settings', settingsRouter);
  api.use('/catalog', catalogRouter);
  api.use(['/warehouse', '/periods', '/reports', '/dashboard', '/receipts'], denySandboxedBrigadier);
  api.use('/reports', requirePerm('report', 'read'));
  api.use('/dashboard/insights', requirePerm('dashboard.insights', 'read'));
  api.use('/dashboard', requirePerm('dashboard', 'read'));
  api.use('/shift-reports', readGuard('shifts'));
  api.use('/schedule', readGuard('schedule'));
  api.use('/warehouse', warehouseRouter);
  api.use('/receipts', requirePerm('receipts'), receiptsRouter);
  // Reading needs the grant; each write checks its exact action itself (canWriteSales), with the month lock.
  api.use('/sales', readGuard('sales'), salesRouter);
  api.use('/spares', requirePerm('spares'), sparesRouter);
  api.use('/attendance', readGuard('attendance'), attendanceRouter);
  api.use('/telegram', telegramRouter);
  api.use('/shift-approvals', shiftApprovalsRouter);
  api.use('/features', featuresRouter);
  api.use('/alerts', alertsRouter);
  api.use('/plan', planRouter);
  api.use('/downtime', downtimeRouter);
  api.use('/scrap', scrapRouter);
  api.use('/debts', debtsRouter);
  api.use('/periods', periodsRouter);
  api.use('/audit', auditRouter);
  api.use('/notifications', requirePerm('notifications', 'read'), notificationsRouter);
  api.use(shiftsRouter);
  api.use(reportsRouter);
  api.use((_req, _res) => {
    throw new AppError('NOT_FOUND', "So'ralgan manzil topilmadi").withKey('err.routeNotFound');
  });

  app.use('/api', api);
  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
