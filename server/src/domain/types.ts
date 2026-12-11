// Domain vocabulary shared by models, calculations, the Excel exporter and routes.

/**
 * Core brigades: the four Д/Ж/У/О columns of the report template. Every common aggregate (monthly
 * report, Excel export, dashboard, warehouse stock, schedule rotation) counts these only.
 */
export const BRIGADE_NUMBERS = [1, 2, 3, 4] as const;
export type CoreBrigadeNumber = (typeof BRIGADE_NUMBERS)[number];
/** Any configured brigade: a core one or an added test brigade (5, 6, …). */
export type BrigadeNumber = number;
export const MAX_BRIGADE_NUMBER = 99;

/** Brigades beyond the core four are test brigades: stored normally, excluded from every total. */
export function isCoreBrigade(brigade: number | null | undefined): brigade is CoreBrigadeNumber {
  return (BRIGADE_NUMBERS as readonly number[]).includes(brigade ?? 0);
}

/**
 * superadmin: everything. brigadier: fills and reads shifts of the own brigade. director (production
 * director) and warehouse (warehouse manager): read-only viewers of every report; the director also
 * edits the shift schedule. ceo (general director) sees the statistics (dashboard) only. spares is the owner of the
 * internal warehouse (spare parts for production): enters and edits it, and sees nothing else.
 */
export const ROLES = ['superadmin', 'brigadier', 'director', 'warehouse', 'ceo', 'hr', 'sales', 'spares'] as const;
export type Role = (typeof ROLES)[number];

/**
 * Attendance sheet (табел) marks of a worker for one date. Blank = a day off.
 * day/night: came to that shift (default 12 h), absent: did not come, leave: asked for leave.
 */
export const ATTENDANCE_STATUSES = ['day', 'night', 'absent', 'leave'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
export const DEFAULT_SHIFT_HOURS = 12;

/** 08:00-20:00 = day, 20:00-08:00 (next morning) = night. A night shift belongs to the date it starts on. */
export const SHIFTS = ['day', 'night'] as const;
export type Shift = (typeof SHIFTS)[number];

/**
 * raw_use      — brigade consumed raw material during a shift (xomashyo Д/Ж/У/О columns)
 * raw_in       — raw material received by the warehouse on a day (xomashyo С column, КИРИМ)
 * product_out  — brigade produced packs of a product during a shift (mahsulotlar Д/Ж/У/О)
 * product_sale — finished goods shipped/sold by the warehouse on a day (mahsulotlar С column, СОТУВ)
 */
export const ENTRY_KINDS = ['raw_use', 'raw_in', 'product_out', 'product_sale'] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export const BRIGADE_KINDS: readonly EntryKind[] = ['raw_use', 'product_out'];
export const WAREHOUSE_KINDS: readonly EntryKind[] = ['raw_in', 'product_sale'];

/** Raw-material sections, in report order: stone (merged norm), chemicals, utilities. */
export const RAW_SECTIONS = ['stone', 'chemical', 'utility'] as const;
export type RawSection = (typeof RAW_SECTIONS)[number];

/**
 * Where a raw material is written on the daily shift sheets: any raw section, or the product side (under the
 * finished products). Monthly reports keep using the item's own section.
 */
export const DAILY_SECTIONS = [...RAW_SECTIONS, 'product'] as const;
export type DailySection = (typeof DAILY_SECTIONS)[number];

export const PRODUCT_SECTIONS = ['main', 'nk', 'sort2', 'sort3'] as const;
export type ProductSection = (typeof PRODUCT_SECTIONS)[number];

export const NORM_DISPLAYS = ['number', 'dash', 'blank'] as const;
export type NormDisplay = (typeof NORM_DISPLAYS)[number];

/** Max raw materials shown as allocation columns M..U on the products sheet (template capacity). */
export const MAX_ALLOCATION_COLUMNS = 9;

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
  /** Created by a test brigade; excluded from common reports and from core brigades' catalog. */
  testOnly: boolean;
}

export interface BrigadeSettings {
  number: BrigadeNumber;
  name: string;
  brigadierName: string;
  /** Initial shown in report column headers (Д/Ж/У/О). */
  code: string;
  /** Inactive brigades keep their data but accept no new entries or users. Core ones are always active. */
  active: boolean;
  /**
   * Added brigades only (core ones are always true): show this brigade's figures as extra columns in
   * the in-app monthly report and dashboard. Never affects Excel, core totals or warehouse stock.
   */
  showInReports: boolean;
  /** Same choice for the dashboard. Core brigades may be hidden from either place (display only: totals stay). */
  showInDashboard: boolean;
  /** Report texts this brigade overrides; a missing or empty field falls back to the common texts. */
  texts?: Partial<ReportTexts>;
  /** Derived (number > 4): test brigades never reach common totals. Ignored on input. */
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
  /** Daily shift sheets: the brigade leader hands over, the storekeeper accepts. */
  shiftHandoverSignatures: string[];
  /** Daily shift sheets: the shift chief's report (shift chief, scale operator, energetic, laborant). */
  shiftChiefSignatures: string[];
  /** Raw-material receipts sheet (Excel and print): signature lines at the end. */
  receiptSignatures: string[];
  /** Attendance sheet (tabel, Excel and print): signature lines at the end. */
  attendanceSignatures: string[];
  /** Pay sheet (tabel with wages): the approval block at the top right; {year} is replaced by the sheet's year. */
  attendanceApproval: string[];
  /** Pay sheet title line; {brigade} and {month} (the month name) are replaced. */
  attendancePayTitle: string;
}

export interface SettingsDto {
  /** Optimistic-concurrency token: send back the revision the form was loaded with. */
  revision: number;
  brigades: BrigadeSettings[];
  warehouse: WarehouseSettings;
  texts: ReportTexts;
}
