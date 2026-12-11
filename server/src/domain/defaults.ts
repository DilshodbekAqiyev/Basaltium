// Initial catalog and report texts, taken from the original "2-БРИГАДА ОЙЛИК ХИСОБОТ" workbook.
import type { DailySection, NormDisplay, ProductSection, RawSection, SettingsDto } from './types.js';

export interface RawSeed {
  name: string;
  unit: string;
  section: RawSection;
  /** Placement on the daily shift sheets when it differs from the section. */
  dailySection?: DailySection;
  norm: number | null;
  normDisplay?: NormDisplay;
  perTonDisplay?: NormDisplay;
  trackStock?: boolean;
  excludeFromSubtotal?: boolean;
  allocate?: boolean;
  hiddenInExport?: boolean;
}

/** The chemical section's technical waste line, named as the plant writes it. */
export const TECH_WASTE_NAME = 'Техник чиқинди (АТХОТ)';
/** What the same line was called before it was renamed; existing databases are migrated from it. */
export const LEGACY_TECH_WASTE_NAME = 'Техник чикинди';

export const DEFAULT_RAWS: RawSeed[] = [
  { name: 'Базальтовый Щебень', unit: 'кг', section: 'stone', norm: 1250, allocate: true },
  { name: 'Доломитовый щебень', unit: 'кг', section: 'stone', norm: null, allocate: true },
  { name: 'Техник чикинди', unit: 'кг', section: 'stone', norm: null },
  { name: 'Щебень доменный', unit: 'кг', section: 'stone', norm: null, allocate: true },
  { name: 'Пленка полиэтиленовая ', unit: 'кг', section: 'chemical', norm: 10, allocate: true },
  { name: 'Фенолформальдегидная смола', unit: 'кг', section: 'chemical', norm: 110, allocate: true },
  { name: 'Электроды графитированные UHP', unit: 'кг', section: 'chemical', norm: 4, allocate: true },
  {
    name: 'Уреидопропилтриметоксисилан (3-Ureidopropyltrimethoxysilane), SiSiB РС2510>98Т',
    unit: 'кг',
    section: 'chemical',
    norm: 0.2,
    allocate: true,
  },
  { name: 'Водозащигные-эмульсия масляно-силиконовая', unit: 'кг', section: 'chemical', norm: 3 },
  {
    name: 'Эмульсия силиконовая в первичных формах, предназначена для использования в качестве гидрофобного средства в производстве теплоизоляционных материалов',
    unit: 'кг',
    section: 'chemical',
    norm: 2,
    allocate: true,
  },
  { name: 'Аммоний сулфат', unit: 'кг', section: 'chemical', norm: 1.5, allocate: true },
  {
    name: TECH_WASTE_NAME,
    unit: 'кг',
    section: 'chemical',
    dailySection: 'product',
    norm: null,
    normDisplay: 'dash',
    perTonDisplay: 'dash',
    excludeFromSubtotal: true,
  },
  { name: 'Электр энергия', unit: 'кв/ч', section: 'utility', norm: 1650, trackStock: false },
  { name: 'Табиий газ', unit: 'м3', section: 'utility', norm: 35, trackStock: false },
  { name: 'Сув', unit: 'м3', section: 'utility', norm: 2.5, trackStock: false },
  { name: 'Сув чиқин', unit: 'м3', section: 'utility', norm: null, normDisplay: 'blank', trackStock: false },
  {
    name: 'Салярка',
    unit: 'л',
    section: 'utility',
    norm: null,
    normDisplay: 'blank',
    perTonDisplay: 'blank',
    hiddenInExport: true,
  },
];

export interface ProductSeed {
  name: string;
  length: number;
  width: number;
  thickness: number;
  density: number;
  perPack: number;
  section: ProductSection;
}

type ProductSpec = Pick<ProductSeed, 'length' | 'width' | 'thickness' | 'density' | 'section'>;

const SORT_SUFFIX: Record<ProductSection, string> = { main: '', nk: ' (нк)', sort2: ' (2-сорт)', sort3: ' (3-сорт)' };

/** Workbook naming of a grade ("marka"), used for defaults and for products created without a name. */
export function productAutoName(spec: ProductSpec): string {
  return `П-${spec.density} (${spec.length}*${spec.width}*${spec.thickness})${SORT_SUFFIX[spec.section]}`;
}

const panel = (density: number, perPack: number, section: ProductSection, thickness = 50): ProductSeed => ({
  name: productAutoName({ length: 1200, width: 600, thickness, density, section }),
  length: 1200,
  width: 600,
  thickness,
  density,
  perPack,
  section,
});

export const DEFAULT_PRODUCTS: ProductSeed[] = [
  panel(40, 8, 'main'),
  panel(50, 8, 'main'),
  panel(100, 6, 'main'),
  panel(90, 6, 'main'),
  panel(80, 8, 'main'),
  panel(120, 6, 'main'),
  panel(140, 6, 'main'),
  panel(100, 3, 'nk', 100),
  panel(50, 8, 'nk'),
  panel(100, 6, 'nk'),
  panel(120, 6, 'nk'),
];

export const DEFAULT_SETTINGS: SettingsDto = {
  revision: 0,
  brigades: [
    { number: 1, name: '1-бригада', brigadierName: '', code: 'Д', active: true, showInReports: true, showInDashboard: true, test: false },
    { number: 2, name: '2-бригада', brigadierName: '', code: 'Ж', active: true, showInReports: true, showInDashboard: true, test: false },
    { number: 3, name: '3-бригада', brigadierName: '', code: 'У', active: true, showInReports: true, showInDashboard: true, test: false },
    { number: 4, name: '4-бригада', brigadierName: '', code: 'О', active: true, showInReports: true, showInDashboard: true, test: false },
  ],
  warehouse: {
    rawManagerName: 'Махмуд',
    rawHeader: 'ОМБОР МАХМУД АКА',
    rawCode: 'С',
    productManagerName: 'Шерзод',
    productHeader: 'ОМБОР ШЕРЗОД АКА',
    productCode: 'С',
  },
  texts: {
    companyName: '"Сурхон Сендвич" МЧЖ',
    lineName: '2-бригада',
    rawApprovalDateLine: '"____" _______________{year} й.',
    rawApproveWord: '"Тастиклайман"',
    rawApproverLine: 'Холматов М. _______',
    rawSignatures: ['Бош энергетик: ___________ А.Бойқобилов', 'Смена бошлиғи: ___________ Ж.Халбаев'],
    productApproveWord: '"Тастиклайман"',
    productApproverLine: 'Ишлаб чиқариш директори:________ М.Холматов ',
    productApproverLineRight: 'Ишлаб чиқариш директори:_____________ М.Холматов ',
    productSignatures: [
      'Бош бугалтир: ________________ Хайдаркулов Алишер',
      'Смена бошлиғи:      _______________    КУВАТАЕВ ТУЛКЕН ',
      'Омбор бошлиғи      _______________    Кулбойев А.',
    ],
    productSignaturesRight: [
      'Бош бугалтир: ________________ Хайдаркулов Алишер',
      'Смена бошлиғи:      _______________    КУВВАТАЛИЕВ ТУЛКИН',
      'Омбор бошлиғи      _______________    Кулбойев А.',
    ],
    shiftHandoverSignatures: [
      'Топширди- Бригада бошлиғи:  _____________     Шомуродов А.',
      'Қабул қилди- Омборчи: _____________                           Тангиров Х.',
    ],
    shiftChiefSignatures: [
      'Смена бошлиғи: _______ КУВВАТАЛИЕВ Т.',
      'Торозибон бегиловчи: __________',
      'Бош энергетик: __________',
      'Лаборант: __________',
    ],
    receiptSignatures: ['Омборчи: ______________________', 'Ишлаб чиқариш директори: ______________________'],
    attendanceSignatures: [
      'Бригада бошлиғи: ______________________',
      'Кадрлар бўлими бошлиғи: ______________________',
      'Ишлаб чиқариш директори: ______________________',
    ],
    attendanceApproval: ['Тасдиқлайман', 'Ишлаб чиқариш бўйича директор', 'М. Холматов', '"____" _______________{year} й.'],
    attendancePayTitle: '{brigade}-бригада ишчи ходимларига {month} ойи учун иш ҳақи тўлаш',
  },
};

export const MONTHS_CYRILLIC_UPPER = [
  'ЯНВАРЬ', 'ФЕВРАЛЬ', 'МАРТ', 'АПРЕЛЬ', 'МАЙ', 'ИЮН',
  'ИЮЛЬ', 'АВГУСТ', 'СЕНТЯБРЬ', 'ОКТЯБРЬ', 'НОЯБРЬ', 'ДЕКАБРЬ',
];
export const MONTHS_CYRILLIC_TITLE = MONTHS_CYRILLIC_UPPER.map((m) => m.charAt(0) + m.slice(1).toLowerCase());
export const MONTHS_LATIN_LOWER = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
];
