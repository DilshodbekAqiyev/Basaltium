// Mirrors docs/API.md and server/src/domain/{types,report}.ts. Keep in sync with the backend.

/** Core brigades: the Д/Ж/У/О report columns. Common totals, dashboard and schedule use these only. */
export const BRIGADE_NUMBERS = [1, 2, 3, 4] as const;
export type CoreBrigadeNumber = (typeof BRIGADE_NUMBERS)[number];
/** Any configured brigade: a core one or a test brigade (5, 6, …) added in settings. */
export type BrigadeNumber = number;
/** Upper bound the server accepts for a brigade number. */
export const MAX_BRIGADE_NUMBER = 99;

/**
 * A brigadier of a hidden added brigade (not shown in reports): kept away from common pages (the
 * server answers 403).
 */
export function isSandboxedBrigadier(
  user: { role: Role; brigade: number | null },
  brigades: readonly Pick<BrigadeSettings, 'number' | 'showInReports' | 'showInDashboard'>[],
): boolean {
  if (user.role !== 'brigadier' || isCoreBrigade(user.brigade)) return false;
  return !brigades.some((b) => b.number === user.brigade && (b.showInReports || b.showInDashboard));
}

/** Test brigades (number > 4) store data normally but never reach common totals. */
export function isCoreBrigade(brigade: number | null | undefined): brigade is CoreBrigadeNumber {
  return (BRIGADE_NUMBERS as readonly number[]).includes(brigade ?? 0);
}

/** director: production director, warehouse: warehouse manager (both read every report), ceo: statistics only. */
export type Role = 'superadmin' | 'brigadier' | 'director' | 'warehouse' | 'ceo' | 'hr' | 'sales' | 'spares';

/** Attendance sheet: came on the day / night shift, did not come, asked for leave. No mark = a day off. */
export type AttendanceStatus = 'day' | 'night' | 'absent' | 'leave';
export interface AttendanceCell {
  status: AttendanceStatus;
  hours: number;
}
export interface AttendanceWorkerDto {
  id: string;
  fullName: string;
  position: string;
  active: boolean;
  /** The worker has joined the Telegram bot (the chat id itself stays on the server). */
  telegram: boolean;
  /** Keyed by day of the month. */
  marks: Record<string, AttendanceCell>;
  /** The month's wages; sent only to the superadmin, the production director and the general director. */
  pay?: WorkerPayDto;
}
/** Wages of one worker for the month, worked out by the server from the marks, the hourly rate and the overtime hours. */
export interface WorkerPayDto {
  rate: number;
  overtimeHours: number;
  nightOvertimeHours: number;
  baseHours: number;
  nightHours: number;
  basePay: number;
  nightPay: number;
  overtimePay: number;
  total: number;
  /** The worker's share of the monthly fund (rate times the 180 norm hours). */
  fund: number;
}
export interface PaySummaryDto {
  fund: number;
  total: number;
  extra: number;
  fromFund: number;
}
export interface AttendanceSheetDto {
  brigade: BrigadeNumber;
  year: number;
  month: number;
  days: number;
  canEdit: boolean;
  /** Present only with the wages: who may see them, and whether the user may type the rates and overtime in. */
  paySummary?: PaySummaryDto;
  canEditPay?: boolean;
  workers: AttendanceWorkerDto[];
}
/** Hourly rate and overtime hours of some workers; a field left out stays as it was. */
export interface AttendancePayInput {
  worker: string;
  hourlyRate?: number;
  overtimeHours?: number;
  nightOvertimeHours?: number;
}
/** The printable sheet (the same model feeds the Excel file). */
export interface AttendancePrintDto {
  title: string;
  days: number;
  rows: {
    number: number;
    fullName: string;
    position: string;
    cells: string[];
    days: number;
    hours: number;
    nightDays: number;
    absent: number;
    leave: number;
    pay: WorkerPayDto | null;
  }[];
  legend: string;
  signatures: string[];
  /** The pay sheet's extras; null for those who may not see wages. */
  pay: { approval: string[]; title: string; summary: PaySummaryDto } | null;
}
/** status null clears the cell. */
export interface AttendanceMarkInput {
  worker: string;
  date: string;
  status: AttendanceStatus | null;
  hours: number | null;
}
export type Shift = 'day' | 'night';
export type NormDisplay = 'number' | 'dash' | 'blank';
export type RawSection = 'stone' | 'chemical' | 'utility';
/** Where a raw material is written on the daily shift sheets: a raw section, or under the finished products. */
export type DailySection = RawSection | 'product';
export type ProductSection = 'main' | 'nk' | 'sort2' | 'sort3';
export type SchedulePattern = '2-2-4' | '1-1-2';

export const MAX_ALLOCATION_COLUMNS = 9;

export type QtyMap = Record<string, number>;
export type QtyPatch = Record<string, number | null>;

export interface UserDto {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  brigade: BrigadeNumber | null;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** What the person may do (role grid plus own overrides); present on the signed-in user. */
  permissions?: Grants;
}

export type PermAction = 'create' | 'read' | 'update' | 'delete';
export const PERM_ACTIONS: readonly PermAction[] = ['create', 'read', 'update', 'delete'];
/** Allowed actions per permission key. */
export type Grants = Record<string, readonly PermAction[]>;

export interface PermLabel {
  uz: string;
  ru: string;
  en: string;
}

export interface PermissionDef {
  key: string;
  group: string;
  label: PermLabel;
  actions: readonly PermAction[];
  defaults: Partial<Record<Role, string>>;
}

export interface PermissionGroupDto {
  id: string;
  label: PermLabel;
}

export interface PermissionUserRow {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  active: boolean;
  overrides: Record<string, PermAction[]>;
  effective: Grants;
}

export interface PermissionGridDto {
  groups: PermissionGroupDto[];
  permissions: PermissionDef[];
  roles: { role: Role; grants: Grants; customized: boolean }[];
  users: PermissionUserRow[];
}

export interface RawMaterialDto {
  id: string;
  name: string;
  unit: string;
  section: RawSection;
  /** Placement on the daily shift sheets; null follows `section`. */
  dailySection: DailySection | null;
  order: number;
  norm: number | null;
  normDisplay: NormDisplay;
  perTonDisplay: NormDisplay;
  trackStock: boolean;
  excludeFromSubtotal: boolean;
  allocate: boolean;
  hiddenInExport: boolean;
  active: boolean;
}

export interface ProductDto {
  id: string;
  name: string;
  length: number;
  width: number;
  thickness: number;
  density: number;
  perPack: number;
  section: ProductSection;
  order: number;
  active: boolean;
  /** Added by a test brigade: only test brigades pick it and common reports leave it out. */
  testOnly: boolean;
}

export type RawMaterialInput = Omit<RawMaterialDto, 'id'>;
/**
 * Create body. Dimensions are required; a blank name gets the server's auto name
 * (П-{density} ({length}*{width}*{thickness})) and the section defaults to 'main'.
 * Creating a grade that already exists (same section and dimensions) returns the existing one.
 */
export type ProductInput = Pick<ProductDto, 'length' | 'width' | 'thickness' | 'density' | 'perPack'> &
  Partial<Pick<ProductDto, 'name' | 'section' | 'order' | 'active'>>;

export interface CatalogDto {
  raws: RawMaterialDto[];
  products: ProductDto[];
}

export interface BrigadeSettings {
  number: BrigadeNumber;
  name: string;
  brigadierName: string;
  code: string;
  /** Inactive (test) brigades keep their data but accept no entries or new users. */
  active: boolean;
  /** Added brigades: shown as extra columns in the in-app report and dashboard (never in Excel). Core: always true. */
  showInReports: boolean;
  /** Same for the dashboard. Core brigades may be hidden from either place (display only: totals stay). */
  showInDashboard: boolean;
  /** Report texts this brigade overrides; a missing or empty field falls back to the common texts. */
  texts?: Partial<ReportTexts>;
  /** Set by the server for number > 4; ignored on save. */
  test: boolean;
}

export interface WarehouseSettings {
  rawManagerName: string;
  rawHeader: string;
  rawCode: string;
  productManagerName: string;
  productHeader: string;
  productCode: string;
}

export interface ReportTexts {
  /** Company name in the shift schedule title. */
  companyName: string;
  lineName: string;
  rawApprovalDateLine: string;
  rawApproveWord: string;
  rawApproverLine: string;
  rawSignatures: string[];
  productApproveWord: string;
  productApproverLine: string;
  productApproverLineRight: string;
  productSignatures: string[];
  productSignaturesRight: string[];
  shiftHandoverSignatures: string[];
  shiftChiefSignatures: string[];
  receiptSignatures: string[];
  attendanceSignatures: string[];
  /** Pay sheet: the approval block at the top right ({year} is replaced by the sheet's year) and the title line ({brigade}, {month}). */
  attendanceApproval: string[];
  attendancePayTitle: string;
}

export interface SettingsDto {
  /** Optimistic-concurrency token: saving with an outdated revision fails with 409. */
  revision: number;
  brigades: BrigadeSettings[];
  warehouse: WarehouseSettings;
  texts: ReportTexts;
}

export interface CurrentShiftDto {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber | null;
  serverTime: string;
}

export interface ScheduleAssignment {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber | null;
}

export interface ScheduleDto {
  assignments: ScheduleAssignment[];
}

export interface GenerateScheduleInput {
  year: number;
  month: number;
  pattern: SchedulePattern;
  anchorDate: string;
  order: BrigadeNumber[];
}

export interface ShiftReportDto {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
  scheduledBrigade: BrigadeNumber | null;
  locked: boolean;
  canEdit: boolean;
  reason: string | null;
  /** Translation key of `reason` (the server names it), with its {placeholders}. */
  reasonKey: string | null;
  reasonParams: Record<string, string | number> | null;
  raw_use: QtyMap;
  product_out: QtyMap;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ShiftReportInput {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
  raw_use: QtyPatch;
  product_out: QtyPatch;
}

export interface ShiftSummaryDto {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber;
  packs: number;
  tons: number;
  rawItems: number;
  productItems: number;
  updatedAt: string;
  updatedBy: string;
}

/** One finished product's stock on a day (packs, plus the volume and weight of the closing balance). */
export interface StockRowDto {
  id: string;
  name: string;
  section: ProductSection;
  perPack: number;
  opening: number;
  produced: number;
  sold: number;
  balance: number;
  m3: number;
  tons: number;
}

export interface StockSheetDto {
  date: string;
  rows: StockRowDto[];
  totals: Pick<StockRowDto, 'opening' | 'produced' | 'sold' | 'balance' | 'm3' | 'tons'>;
}

export interface WarehouseDayDto {
  date: string;
  locked: boolean;
  raw_in: QtyMap;
  product_sale: QtyMap;
  /** Raw materials whose intake that day comes from the receipts ledger (read-only in the daily form). */
  receipted: string[];
}

export interface SaleLineDto {
  product: string;
  name: string;
  perPack: number;
  packs: number;
  price: number | null;
  m3: number;
  tons: number;
  amount: number | null;
}

export interface SaleTotalsDto {
  packs: number;
  m3: number;
  tons: number;
  amount: number | null;
}

/** One nakladnoy (a sale to one buyer, on one vehicle). */
export interface SaleDto {
  id: string;
  number: string;
  date: string;
  status: 'active' | 'cancelled';
  sellerName: string;
  sellerAddress: string;
  customer: string;
  customerAddress: string;
  transport: string;
  vehicle: string;
  driver: string;
  driverPhone: string;
  guard: string;
  receiver: string;
  handedBy: string;
  note: string;
  lines: SaleLineDto[];
  totals: SaleTotalsDto;
}

export interface SaleSummaryDto extends SaleTotalsDto {
  key: string;
  name: string;
  sales: number;
}

export interface SaleListDto {
  year: number;
  month: number;
  locked: boolean;
  sales: SaleDto[];
  totals: SaleTotalsDto & { sales: number };
  byCustomer: SaleSummaryDto[];
  byProduct: SaleSummaryDto[];
}

/** Internal warehouse (spare parts for production). */
export type SpareMoveKind = 'in' | 'out';

export interface SpareItemDto {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  opening: number;
  in: number;
  out: number;
  closing: number;
  balance: number;
}

export interface SpareMoveDto {
  id: string;
  item: string;
  itemName: string;
  unit: string;
  date: string;
  kind: SpareMoveKind;
  qty: number;
  party: string;
  note: string;
}

export interface SpareMonthDto {
  year: number;
  month: number;
  items: SpareItemDto[];
  moves: SpareMoveDto[];
}

export interface SpareItemInput {
  name: string;
  unit: string;
  active: boolean;
}

export interface SpareMoveInput {
  item: string;
  date: string;
  kind: SpareMoveKind;
  qty: number;
  party: string;
  note: string;
}

export const LOOKUP_KINDS = ['customer', 'transport', 'vehicle', 'driver', 'guard', 'receiver', 'keeper', 'seller'] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];
export type SaleLookups = Record<LookupKind, { value: string; extra: string }[]>;

/** The selling company of the last nakladnoy: the form starts with it. */
export interface SaleSellerDto {
  name: string;
  address: string;
}

export interface SaleMetaDto {
  seller: SaleSellerDto;
  products: ProductDto[];
  lookups: SaleLookups;
  defaultKeeper: string;
  maxLines: number;
}

export interface SaleInput {
  date: string;
  sellerName: string;
  sellerAddress: string;
  customer: string;
  customerAddress: string;
  transport: string;
  vehicle: string;
  driver: string;
  driverPhone: string;
  guard: string;
  receiver: string;
  handedBy: string;
  note: string;
  lines: { product: string; packs: number; price: number | null }[];
}

export interface ReceiptDto {
  id: string;
  date: string;
  item: string;
  /** Quantity on the delivery note. */
  invoiceQty: number;
  /** Quantity accepted at the plant; this feeds the stock. */
  acceptedQty: number;
  supplier: string;
  wagons: number | null;
  /** Free-text comment. */
  note: string;
}

export type ReceiptInput = Omit<ReceiptDto, 'id'>;

export interface ReceiptListDto {
  from: string;
  to: string;
  rows: ReceiptDto[];
  suppliers: string[];
  /** 'YYYY-MM' of months in the range that are closed. */
  lockedMonths: string[];
}

export interface ReceiptSheetRowDto {
  number: number;
  /** DD.MM.YYYY */
  date: string;
  invoiceQty: number;
  acceptedQty: number;
  diff: number;
  supplier: string;
  wagons: number | null;
  note: string;
}

export interface ReceiptSheetTotalsDto {
  count: number;
  invoiceQty: number;
  acceptedQty: number;
  diff: number;
  wagons: number;
}

export interface ReceiptSheetSectionDto {
  name: string;
  unit: string;
  rows: ReceiptSheetRowDto[];
  totals: ReceiptSheetTotalsDto;
}

/** Printable receipts sheet of a period; the Excel file is built from the same model. */
export interface ReceiptSheetDto {
  title: string;
  filters: string[];
  sections: ReceiptSheetSectionDto[];
  grandTotals: ReceiptSheetTotalsDto | null;
  signatures: string[];
}

export interface WarehouseDayInput {
  date: string;
  raw_in: QtyPatch;
  product_sale: QtyPatch;
}

export interface PeriodDto {
  year: number;
  month: number;
  locked: boolean;
  rawOpening: QtyMap;
  productOpening: QtyMap;
  rawOpeningAuto: QtyMap;
  productOpeningAuto: QtyMap;
}

export interface OpeningsInput {
  rawOpening: QtyPatch;
  productOpening: QtyPatch;
}

/** day index 0..days-1 → [С, b1, b2, b3, b4]; null where nothing was entered. */
export type DayCells = (number | null)[][];

export interface RawRow {
  item: RawMaterialDto;
  days: DayCells;
  opening: number;
  incoming: number;
  byBrigade: number[];
  total: number;
  closing: number;
  perTon: number | null;
}

export interface RawSubtotal {
  section: RawSection;
  norm: number;
  total: number;
  opening: number;
  incoming: number;
  closing: number;
  byBrigade: number[];
  perTon: number | null;
}

export interface ProductRow {
  item: ProductDto;
  days: DayCells;
  opening: number;
  sales: number;
  byBrigade: number[];
  produced: number;
  closing: number;
  packs: number;
  tons: number;
  m2: number;
  m3: number;
  allocations: number[];
}

export interface ProductTotals {
  packs: number;
  tons: number;
  m2: number;
  m3: number;
  opening: number;
  sales: number;
  closing: number;
  produced: number;
  byBrigade: number[];
  allocations: number[];
}

export interface MonthReportDto {
  year: number;
  month: number;
  days: number;
  producedTons: number;
  rawSections: { section: RawSection; rows: RawRow[]; subtotal: RawSubtotal | null }[];
  productSections: { section: ProductSection; rows: ProductRow[]; subtotal: ProductTotals }[];
  productGrandTotal: ProductTotals;
  allocationItems: RawMaterialDto[];
  brigadeProductionTons: number[];
  locked: boolean;
  /** Added brigades shown in reports; never part of the totals above or of the Excel export. */
  extraBrigades: ExtraBrigadesReport;
}

type ExtraDayCells = (number | null)[][];

export interface ExtraBrigadesReport {
  brigades: { number: BrigadeNumber; name: string; code: string }[];
  raws: { item: RawMaterialDto; days: ExtraDayCells; byBrigade: number[]; total: number }[];
  products: { item: ProductDto; days: ExtraDayCells; byBrigade: number[]; produced: number; tons: number; m2: number; m3: number }[];
  productTotals: { byBrigade: number[]; produced: number; tons: number; m2: number; m3: number };
  brigadeProductionTons: number[];
}

export interface DashboardDto {
  year: number;
  month: number;
  producedTons: number;
  producedPacks: number;
  producedM3: number;
  /** Core brigades only: test brigades never reach the dashboard. */
  brigades: {
    number: CoreBrigadeNumber;
    name: string;
    code: string;
    packs: number;
    tons: number;
    /** Person-hours worked in the month (from the tabel) and kilograms made per person-hour (null without hours). */
    workedHours: number;
    kgPerHour: number | null;
    shifts: number;
    shown: boolean;
  }[];
  /** Added brigades shown in reports, beside the core figures (not in producedTons). */
  extraBrigades: { number: BrigadeNumber; name: string; code: string; packs: number; tons: number; workedHours: number; kgPerHour: number | null; shifts: number }[];
  producedTonsWithExtras: number;
  daily: { date: string; tons: number; byBrigade: number[]; extraByBrigade: number[] }[];
  norms: { id: string; name: string; unit: string; norm: number | null; actual: number | null }[];
  /** The month's nakladnoy sales (cancelled ones left out). Null unless the user is the superadmin, the production director or the general director. */
  sales: {
    sales: number;
    packs: number;
    m3: number;
    tons: number;
    amount: number | null;
    byProduct: { name: string; packs: number; m3: number; tons: number }[];
    byCustomer: { name: string; packs: number; m3: number; tons: number }[];
  } | null;
  /** Finished goods in the warehouse at the end of `date` (today while the month runs, else its last or first day). Null like `sales`. */
  stock: {
    date: string;
    totals: { packs: number; m3: number; tons: number };
    rows: { id: string; name: string; packs: number; m3: number; tons: number }[];
  } | null;
  /** The month's monthly fund and wages (core brigades). Null unless the user is the superadmin, the production director or the general director. */
  payroll: (PaySummaryDto & { brigades: ({ number: number; name: string; code: string } & PaySummaryDto)[] }) | null;
  current: { date: string; shift: Shift; brigade: BrigadeNumber | null };
  locked: boolean;
}

export interface AuditEntryDto {
  id: string;
  createdAt: string;
  username: string;
  action: string;
  entity: string;
  details: unknown;
}

/** One in-app notice to the administrator: a change somebody else made in the system. */
export interface NotificationDto {
  id: string;
  title: string;
  body: string;
  action: string;
  entity: string;
  actor: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationsDto {
  unread: number;
  items: NotificationDto[];
}

export interface UserCreateInput {
  username: string;
  fullName: string;
  password: string;
  role: Role;
  brigade: BrigadeNumber | null;
}

export type UserPatchInput = Partial<{
  fullName: string;
  role: Role;
  brigade: BrigadeNumber | null;
  active: boolean;
  password: string;
}>;

/** One brigade raw-material consumption sheet, as printed (GET /reports/:y/:m/brigade-raw). */
export type SheetValue = number | '-' | null;

export interface BrigadeRawRow {
  kind: 'item' | 'subtotal';
  number: number | null;
  name: string;
  unit: string;
  norm: SheetValue;
  /** Rows the norm cell spans downward; 0 where a span above covers it. */
  normSpan: number;
  normDecimals: 0 | 2;
  perTon: SheetValue;
  amount: SheetValue;
}

export interface BrigadeRawSheetDto {
  brigade: number;
  title: string;
  approvalDate: string;
  approveWord: string;
  approverLine: string;
  rows: BrigadeRawRow[];
  signatures: string[];
}

export interface BrigadeProductRow {
  kind: 'item' | 'subtotal' | 'total';
  number: number | null;
  name: string;
  length: number | null;
  width: number | null;
  thickness: number | null;
  density: number | null;
  perPack: number | null;
  packs: number;
  tons: number;
  m2: number;
  m3: number;
  /** Raw material spent on this row, one value per allocation column. */
  allocations: number[];
}

export interface BrigadeProductSheetDto {
  brigade: number;
  title: string;
  approveWord: string;
  approverLine: string;
  approverLineRight: string;
  allocationNames: string[];
  rows: BrigadeProductRow[];
  signaturesLeft: string[];
  signaturesRight: string[];
}

export interface ShiftSheetProduct {
  number: number;
  name: string;
  perPack: number;
  packs: number;
  m2: number;
  m3: number;
  kg: number;
}

export interface ShiftSheetRaw {
  kind: 'item' | 'subtotal';
  number: number | null;
  name: string;
  unit: string;
  norm: number | null;
  /** Rows the norm cell spans downward; 0 where a span above covers it. */
  normSpan: number;
  perTon: number | null;
  /** Null when nothing was entered for this material: the cell stays empty. */
  amount: number | null;
}

export interface ShiftSheetDto {
  brigade: number;
  shift: Shift;
  handoverTitle: string;
  chiefTitle: string;
  approveWord: string;
  approverLine: string;
  products: ShiftSheetProduct[];
  totals: { packs: number; m2: number; m3: number; kg: number; tons: number };
  raws: ShiftSheetRaw[];
  /** Raw materials written under the finished products, outside the produced totals. */
  extras: { name: string; unit: string; amount: number | null }[];
  handoverSignatures: string[];
  chiefSignatures: string[];
}

/** Extra director statistics (`GET /dashboard/insights`); mirrors server/src/services/insights*.ts. */
export interface InsightComparisonPoint {
  year: number;
  month: number;
  tons: number;
  packs: number;
  m3: number;
  soldTons: number;
  soldAmount: number | null;
}

export interface InsightNormRow {
  id: string;
  name: string;
  unit: string;
  norm: number;
  actual: number | null;
  deltaPct: number | null;
  excess: number | null;
  /** Per core brigade 1-4: usage per ton. */
  byBrigade: (number | null)[];
}

export interface InsightBrigadeRank {
  number: number;
  name: string;
  tons: number;
  shifts: number;
  tonsPerShift: number | null;
  dayTons: number;
  nightTons: number;
  dayShifts: number;
  nightShifts: number;
  overNorm: number;
  avgDeltaPct: number | null;
}

export interface InsightRawCover {
  id: string;
  name: string;
  unit: string;
  opening: number;
  incoming: number;
  used: number;
  closing: number;
  avgDaily: number | null;
  daysLeft: number | null;
}

export interface InsightTrendPoint {
  year: number;
  month: number;
  sales: number;
  cancelled: number;
  m3: number;
  tons: number;
  amount: number | null;
  avgPrice: number | null;
}

export interface InsightsDto {
  year: number;
  month: number;
  production: {
    comparison: { current: InsightComparisonPoint; previous: InsightComparisonPoint; lastYear: InsightComparisonPoint };
    sorts: { section: ProductSection; tons: number; previousTons: number }[];
    norms: InsightNormRow[];
    brigades: InsightBrigadeRank[];
    rawCover: InsightRawCover[];
  };
  operations: {
    sales: {
      trend: InsightTrendPoint[];
      buyers: { name: string; sales: number; m3: number; amount: number | null; sharePct: number }[];
      products: { name: string; packs: number; m3: number; amount: number | null }[];
    };
    unsold: { id: string; name: string; packs: number; tons: number; lastSale: string | null; idleDays: number | null }[];
    attendance: {
      number: number;
      name: string;
      marks: number;
      worked: number;
      absent: number;
      leave: number;
      absentPct: number | null;
      leavePct: number | null;
      hours: number;
      overtimeHours: number;
    }[];
    discipline: {
      brigades: { number: number; name: string; reports: number; late: number; avgLateHours: number | null; missing: number }[];
      missing: { date: string; shift: Shift; brigade: number }[];
    };
    spares: {
      topUsed: { name: string; unit: string; out: number; moves: number }[];
      low: { name: string; unit: string; balance: number; monthlyUse: number; monthsLeft: number | null }[];
    };
  };
}
