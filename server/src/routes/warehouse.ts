// Warehouse daily inputs (КИРИМ / СОТУВ), month periods (opening balances, lock), reports and export.
import { Router } from 'express';
import { z } from 'zod';
import { AttendanceMark } from '../models/Attendance.js';
import { Entry } from '../models/Entry.js';
import { Period, ShiftAssignment } from '../models/Period.js';
import { Receipt } from '../models/Receipt.js';
import { AppError, ok, parse } from '../lib/http.js';
import { currentUser, requirePerm } from '../lib/auth.js';
import { config } from '../config.js';
import { currentShift, parseIsoDate } from '../domain/time.js';
import { ReportLoader, isMonthLocked } from '../services/reports.js';
import { canSeeFinishedGoods, canSeePay, canSeeWarehouseStats, canWriteProductSales, canWriteWarehouse } from '../services/permissions.js';
import { payrollOverview } from '../services/payroll.js';
import { finishedGoodsStock, stockDateOf } from '../services/stock.js';
import { salesOverview } from '../services/sales.js';
import { productionInsights } from '../services/insights.js';
import { operationsInsights } from '../services/insightsOps.js';
import { getSettings, textsForBrigade, withCoreBrigades } from '../services/settings.js';
import { loadExtraBrigades } from '../services/extraBrigades.js';
import { audit } from '../services/audit.js';
import { buildBrigadeProductSheet, buildBrigadeProductWorkbook } from '../export/brigadeProductSheet.js';
import { buildBrigadeRawSheet, buildBrigadeRawWorkbook } from '../export/brigadeRawSheet.js';
import { buildMonthWorkbook, exportFileName } from '../export/exporter.js';
import { dateSchema, openingRecordSchema, qtyRecordSchema, yearMonthSchema } from './schemas.js';
import { assertItemsExist, entryOps, writeEntries } from './shifts.js';

export const warehouseRouter = Router();

async function warehouseDay(date: string) {
  const { year, month } = parseIsoDate(date);
  const [entries, locked, receipted] = await Promise.all([
    Entry.find({ date, kind: { $in: ['raw_in', 'product_sale'] } }).lean(),
    isMonthLocked(year, month),
    Receipt.distinct('item', { date }),
  ]);
  const raw_in: Record<string, number> = {};
  const product_sale: Record<string, number> = {};
  for (const e of entries) (e.kind === 'raw_in' ? raw_in : product_sale)[String(e.item)] = e.qty;
  // Items with receipts that day take their intake from the receipts ledger, not from this form.
  return { date, locked, raw_in, product_sale, receipted: receipted.map(String) };
}

warehouseRouter.get('/', requirePerm('warehouse', 'read'), async (req, res) => {
  const { date } = parse(z.object({ date: dateSchema }), req.query);
  ok(res, await warehouseDay(date));
});

// Finished-goods stock of the day (opening, produced, sold by nakladnoys, balance per product).
warehouseRouter.get('/stock', requirePerm('stock', 'read'), async (req, res) => {
  const { date } = parse(z.object({ date: dateSchema }), req.query);
  ok(res, await finishedGoodsStock(date));
});

const warehouseBody = z.object({ date: dateSchema, raw_in: qtyRecordSchema, product_sale: qtyRecordSchema });

warehouseRouter.put('/', async (req, res) => {
  const body = parse(warehouseBody, req.body);
  const user = currentUser(req);
  const { year, month } = parseIsoDate(body.date);
  const locked = await isMonthLocked(year, month);
  const decision = canWriteWarehouse(user, locked);
  if (!decision.allowed) throw new AppError(locked ? 'LOCKED' : 'FORBIDDEN', decision.reason ?? 'Ruxsat yo‘q').withKey(decision.reasonKey ?? 'srv.perm.denied', decision.reasonParams);
  // The production director writes the raw-material intake only; a sales quantity in the request is left untouched.
  const productSale = canWriteProductSales(user) ? body.product_sale : {};
  await assertItemsExist(Object.keys(body.raw_in), Object.keys(productSale));
  const receipted = new Set((await Receipt.distinct('item', { date: body.date })).map(String));
  const rawIn = Object.fromEntries(Object.entries(body.raw_in).filter(([id]) => !receipted.has(id)));
  const slot = { date: body.date, shift: null, brigade: null };
  const ops = [
    ...entryOps(slot, 'raw_in', rawIn, user, year, month),
    ...entryOps(slot, 'product_sale', productSale, user, year, month),
  ];
  await writeEntries(ops);
  await audit(user, 'save', 'warehouse', { date: body.date, raw_in: body.raw_in, product_sale: productSale });
  ok(res, await warehouseDay(body.date));
});

// ---------------- periods ----------------
export const periodsRouter = Router();

async function periodView(year: number, month: number) {
  const data = await new ReportLoader().month(year, month);
  return {
    year,
    month,
    locked: data.locked,
    rawOpening: data.explicit.raw,
    productOpening: data.explicit.product,
    rawOpeningAuto: data.auto.raw,
    productOpeningAuto: data.auto.product,
  };
}

periodsRouter.get('/:year/:month', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  ok(res, await periodView(year, month));
});

const openingsBody = z.object({ rawOpening: openingRecordSchema, productOpening: openingRecordSchema });

periodsRouter.put('/:year/:month/openings', requirePerm('openings', 'update'), async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const body = parse(openingsBody, req.body);
  if (await isMonthLocked(year, month)) throw new AppError('LOCKED', "Bu oy yopilgan. Avval oyni oching").withKey('srv.wh.monthLocked');
  await assertItemsExist(Object.keys(body.rawOpening), Object.keys(body.productOpening));
  const set: Record<string, number> = {};
  const unset: Record<string, ''> = {};
  for (const [id, qty] of Object.entries(body.rawOpening)) {
    if (qty === null) unset[`rawOpening.${id}`] = '';
    else set[`rawOpening.${id}`] = qty;
  }
  for (const [id, qty] of Object.entries(body.productOpening)) {
    if (qty === null) unset[`productOpening.${id}`] = '';
    else set[`productOpening.${id}`] = qty;
  }
  await Period.updateOne({ year, month }, { $set: set, $unset: unset, $setOnInsert: { year, month } }, { upsert: true });
  await audit(currentUser(req), 'update', 'openings', { year, month, ...body });
  ok(res, await periodView(year, month));
});

periodsRouter.post('/:year/:month/lock', requirePerm('periodLock', 'update'), async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const { locked } = parse(z.object({ locked: z.boolean() }), req.body);
  const user = currentUser(req);
  await Period.updateOne(
    { year, month },
    { $set: { locked, lockedAt: locked ? new Date() : null, lockedBy: locked ? user.id : null }, $setOnInsert: { year, month } },
    { upsert: true },
  );
  await audit(user, locked ? 'lock' : 'unlock', 'period', { year, month });
  ok(res, await periodView(year, month));
});

// ---------------- reports ----------------
export const reportsRouter = Router();

reportsRouter.get('/reports/:year/:month', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const [data, settings] = await Promise.all([new ReportLoader().month(year, month), getSettings()]);
  // Extras sit beside the core report; the exporter below only ever gets `data.report`.
  ok(res, { ...data.report, locked: data.locked, extraBrigades: await loadExtraBrigades(year, month, settings, 'report') });
});

reportsRouter.get('/reports/:year/:month/export', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const { brigade } = parse(z.object({ brigade: z.coerce.number().int().optional() }), req.query);
  const [data, allSettings] = await Promise.all([new ReportLoader().month(year, month), getSettings()]);
  // The template has exactly four brigade columns; the chosen brigade only decides which texts it carries.
  const settings = { ...withCoreBrigades(allSettings), texts: textsForBrigade(allSettings, brigade) };
  const buffer = await buildMonthWorkbook(data.report, settings);
  const fileName = exportFileName(data.report, settings.texts.lineName);
  await audit(currentUser(req), 'export', 'report', { year, month });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="hisobot_${year}_${String(month).padStart(2, '0')}.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  );
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

const brigadeRawQuery = z.object({ brigade: z.coerce.number().int().min(1).max(4) });

async function loadBrigadeRawSheet(year: number, month: number, brigade: number) {
  const [data, settings] = await Promise.all([new ReportLoader().month(year, month), getSettings()]);
  return buildBrigadeRawSheet(data.report, brigade, textsForBrigade(settings, brigade));
}

// One brigade's raw-material sheet as data (the in-app print page) and as a print-ready workbook.
reportsRouter.get('/reports/:year/:month/brigade-raw', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const { brigade } = parse(brigadeRawQuery, req.query);
  ok(res, await loadBrigadeRawSheet(year, month, brigade));
});

reportsRouter.get('/reports/:year/:month/brigade-raw/export', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const { brigade } = parse(brigadeRawQuery, req.query);
  const buffer = await buildBrigadeRawWorkbook(await loadBrigadeRawSheet(year, month, brigade));
  await audit(currentUser(req), 'export', 'report', { year, month, brigade, sheet: 'raw' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="xom_ashyo_${brigade}_brigada_${year}_${String(month).padStart(2, '0')}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

async function loadBrigadeProductSheet(year: number, month: number, brigade: number) {
  const [data, settings] = await Promise.all([new ReportLoader().month(year, month), getSettings()]);
  return buildBrigadeProductSheet(data.report, brigade, textsForBrigade(settings, brigade));
}

// One brigade's finished-products sheet, same two shapes as the raw-material one.
reportsRouter.get('/reports/:year/:month/brigade-product', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const { brigade } = parse(brigadeRawQuery, req.query);
  ok(res, await loadBrigadeProductSheet(year, month, brigade));
});

reportsRouter.get('/reports/:year/:month/brigade-product/export', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.params);
  const { brigade } = parse(brigadeRawQuery, req.query);
  const buffer = await buildBrigadeProductWorkbook(await loadBrigadeProductSheet(year, month, brigade));
  await audit(currentUser(req), 'export', 'report', { year, month, brigade, sheet: 'product' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="tayyor_mahsulot_${brigade}_brigada_${year}_${String(month).padStart(2, '0')}.xlsx"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
});

reportsRouter.get('/dashboard', async (req, res) => {
  const { year, month } = parse(yearMonthSchema, req.query);
  const settings = await getSettings();
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const now = currentShift(new Date(), config.timeZone);
  const user = currentUser(req);
  // Started together with the report below so the phone does not wait for them one after another.
  const onDutyQuery = ShiftAssignment.findOne({ date: now.date, shift: now.shift }).lean();
  // The warehouse part is not computed (nor sent) for roles that may not see it.
  const warehouseQuery = canSeeFinishedGoods(user)
    ? Promise.all([finishedGoodsStock(stockDateOf(year, month, now.date)), salesOverview(year, month)])
    : Promise.resolve([null, null] as const);
  // Wages and the monthly fund (core brigades, like every KPI) are worked out only for those who may see them.
  const payrollQuery = canSeePay(user) ? payrollOverview(year, month, withCoreBrigades(settings).brigades) : Promise.resolve(null);
  const [data, workedHours, shiftCounts, extras, onDuty, [stockSheet, sales], payroll] = await Promise.all([
    new ReportLoader().month(year, month),
    // Person-hours worked per brigade, from the tabel: the fair base to compare brigades of different size.
    AttendanceMark.aggregate<{ _id: number; hours: number }>([
      { $match: { date: { $gte: `${monthPrefix}-01`, $lte: `${monthPrefix}-31` }, status: { $in: ['day', 'night'] } } },
      { $group: { _id: '$brigade', hours: { $sum: '$hours' } } },
    ]),
    // Shift counts per brigade; only core and visible extra brigades are reported below.
    Entry.aggregate<{ _id: number; shifts: number }>([
      { $match: { year, month, kind: { $in: ['raw_use', 'product_out'] } } },
      { $group: { _id: { brigade: '$brigade', date: '$date', shift: '$shift' } } },
      { $group: { _id: '$_id.brigade', shifts: { $sum: 1 } } },
    ]),
    loadExtraBrigades(year, month, settings, 'dashboard'),
    onDutyQuery,
    warehouseQuery,
    payrollQuery,
  ]);
  const { report } = data;
  const productRows = report.productSections.flatMap((s) => s.rows);
  const hoursOf = (brigade: number): number => workedHours.find((h) => h._id === brigade)?.hours ?? 0;
  /** Kilograms made per person-hour; null while the tabel has no hours for the brigade. */
  const productivity = (brigade: number, tons: number) => {
    const hours = hoursOf(brigade);
    return { workedHours: hours, kgPerHour: hours > 0 ? (tons * 1000) / hours : null };
  };
  const tonsPerPack = (row: (typeof productRows)[number]): number =>
    ((row.item.length * row.item.width * row.item.thickness * row.item.perPack) / 1e9) * (row.item.density / 1000);
  const daily = Array.from({ length: report.days }, (_, dayIndex) => {
    const byBrigade = [1, 2, 3, 4].map((b) => productRows.reduce((acc, row) => acc + (row.days[dayIndex][b] ?? 0) * tonsPerPack(row), 0));
    const extraByBrigade = extras.brigades.map((_, j) =>
      extras.products.reduce((acc, row) => acc + (row.days[dayIndex][j] ?? 0) * (row.produced > 0 ? row.tons / row.produced : 0), 0),
    );
    return {
      date: `${year}-${String(month).padStart(2, '0')}-${String(dayIndex + 1).padStart(2, '0')}`,
      // Core only, like every KPI; visible extra brigades are reported beside it.
      tons: byBrigade.reduce((a, b) => a + b, 0),
      byBrigade,
      extraByBrigade,
    };
  });
  const producedTons = report.brigadeProductionTons.reduce((a, b) => a + b, 0);
  ok(res, {
    year,
    month,
    producedTons,
    producedPacks: productRows.reduce((acc, r) => acc + r.produced, 0),
    producedM3: productRows.reduce((acc, r) => acc + (r.item.length * r.item.width * r.item.thickness * r.item.perPack * r.produced) / 1e9, 0),
    // Index i lines up with the report's byBrigade columns (core brigades 1-4, in order).
    brigades: withCoreBrigades(settings).brigades.map((b, i) => ({
      number: b.number,
      name: b.name,
      code: b.code,
      packs: productRows.reduce((acc, r) => acc + r.byBrigade[i], 0),
      tons: report.brigadeProductionTons[i],
      ...productivity(b.number, report.brigadeProductionTons[i]),
      shifts: shiftCounts.find((s) => s._id === b.number)?.shifts ?? 0,
      // Display only: the totals above still include a core brigade the superadmin hid here.
      shown: b.showInDashboard,
    })),
    extraBrigades: extras.brigades.map((b, j) => ({
      ...b,
      packs: extras.productTotals.byBrigade[j],
      tons: extras.brigadeProductionTons[j],
      ...productivity(b.number, extras.brigadeProductionTons[j]),
      shifts: shiftCounts.find((s) => s._id === b.number)?.shifts ?? 0,
    })),
    producedTonsWithExtras: producedTons + extras.productTotals.tons,
    daily,
    norms: report.rawSections.flatMap((s) =>
      s.rows.map((r) => ({
        id: r.item.id,
        name: r.item.name,
        unit: r.item.unit,
        norm: r.item.normDisplay === 'number' ? r.item.norm : null,
        actual: producedTons > 0 ? r.total / producedTons : null,
      })),
    ),
    // The warehouse: nakladnoy sales of the month and the finished goods in stock at its end (or today).
    sales,
    payroll,
    stock: stockSheet && {
      date: stockSheet.date,
      totals: { packs: stockSheet.totals.balance, m3: stockSheet.totals.m3, tons: stockSheet.totals.tons },
      rows: stockSheet.rows
        .filter((r) => r.balance !== 0)
        .map((r) => ({ id: r.id, name: r.name, packs: r.balance, m3: r.m3, tons: r.tons }))
        .sort((a, b) => b.m3 - a.m3),
    },
    current: { ...now, brigade: onDuty?.brigade ?? null },
    locked: data.locked,
  });
});

// Extra statistics for the superadmin, the production director and the general director (they carry money and stock).
reportsRouter.get('/dashboard/insights', async (req, res) => {
  if (!canSeeWarehouseStats(currentUser(req))) throw new AppError('FORBIDDEN', 'Bu statistikani ko‘rish huquqi yo‘q').withKey('srv.perm.denied');
  const { year, month } = parse(yearMonthSchema, req.query);
  const now = new Date();
  const [production, operations] = await Promise.all([
    productionInsights(year, month, currentShift(now, config.timeZone).date),
    operationsInsights(year, month, now),
  ]);
  ok(res, { year, month, production, operations });
});
