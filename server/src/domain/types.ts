// Domain vocabulary shared by models, calculations, the Excel exporter and routes.

export const BRIGADE_NUMBERS = [1, 2, 3, 4] as const;
export type BrigadeNumber = (typeof BRIGADE_NUMBERS)[number];

export const ROLES = ['superadmin', 'brigadier'] as const;
export type Role = (typeof ROLES)[number];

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

export const PRODUCT_SECTIONS = ['main', 'nk'] as const;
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
}

export interface BrigadeSettings {
  number: BrigadeNumber;
  name: string;
  brigadierName: string;
  /** Initial shown in report column headers (Д/Ж/У/О). */
  code: string;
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
}

export interface SettingsDto {
  brigades: BrigadeSettings[];
  warehouse: WarehouseSettings;
  texts: ReportTexts;
}
