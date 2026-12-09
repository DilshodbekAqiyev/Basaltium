import { isCoreBrigade, type BrigadeNumber, type CoreBrigadeNumber, type NormDisplay, type DailySection, type ProductSection, type RawSection, type Role, type Shift } from './types';

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: 'Superadmin',
  brigadier: 'Brigadir',
  director: 'Ishlab chiqarish direktori',
  warehouse: 'Ombor mudiri',
  ceo: 'Bosh direktor',
  hr: "Kadrlar bo'limi boshlig'i",
  sales: "Sotuv bo'limi",
  spares: 'Ichki ombor egasi',
};

export const SHIFT_LABELS: Record<Shift, string> = {
  day: 'Kunduzgi smena (08:00–20:00)',
  night: 'Tungi smena (20:00–08:00)',
};

export const SHIFT_SHORT: Record<Shift, string> = {
  day: 'Kunduzgi',
  night: 'Tungi',
};

export const RAW_SECTION_LABELS: Record<RawSection, string> = {
  stone: 'Tosh xom ashyo (щебень)',
  chemical: 'Kimyoviy materiallar',
  utility: 'Energiya va kommunal',
};

export const DAILY_SECTION_LABELS: Record<DailySection, string> = { ...RAW_SECTION_LABELS, product: 'Mahsulotlar tomonida' };

export const PRODUCT_SECTION_LABELS: Record<ProductSection, string> = {
  main: 'Asosiy mahsulotlar',
  nk: 'НК mahsulotlar',
  sort2: '2-sort mahsulotlar',
  sort3: '3-sort mahsulotlar',
};

export const NORM_DISPLAY_LABELS: Record<NormDisplay, string> = {
  number: 'Raqam',
  dash: 'Chiziqcha (—)',
  blank: "Bo'sh",
};

/** Static class map so Tailwind can see every brigade colour. */
type BrigadeStyle = { chip: string; dot: string; ring: string; text: string };

const CORE_BRIGADE_STYLES: Record<CoreBrigadeNumber, BrigadeStyle> = {
  1: {
    chip: 'bg-brigade-1/15 text-brigade-1-ink border-brigade-1/30',
    dot: 'bg-brigade-1',
    ring: 'ring-brigade-1',
    text: 'text-brigade-1-ink',
  },
  2: {
    chip: 'bg-brigade-2/15 text-brigade-2-ink border-brigade-2/30',
    dot: 'bg-brigade-2',
    ring: 'ring-brigade-2',
    text: 'text-brigade-2-ink',
  },
  3: {
    chip: 'bg-brigade-3/15 text-brigade-3-ink border-brigade-3/30',
    dot: 'bg-brigade-3',
    ring: 'ring-brigade-3',
    text: 'text-brigade-3-ink',
  },
  4: {
    chip: 'bg-brigade-4/15 text-brigade-4-ink border-brigade-4/30',
    dot: 'bg-brigade-4',
    ring: 'ring-brigade-4',
    text: 'text-brigade-4-ink',
  },
};

/** Test brigades share one neutral, dashed look so they never pass for a core brigade. */
const TEST_BRIGADE_STYLE: BrigadeStyle = {
  chip: 'bg-muted text-muted-foreground border-dashed border-muted-foreground/40',
  dot: 'bg-muted-foreground',
  ring: 'ring-muted-foreground',
  text: 'text-muted-foreground',
};

export function brigadeStyle(brigade: BrigadeNumber): BrigadeStyle {
  return isCoreBrigade(brigade) ? CORE_BRIGADE_STYLES[brigade] : TEST_BRIGADE_STYLE;
}

/** A hidden added brigade: its figures stay out of every common page. */
export const TEST_BRIGADE_NOTE = 'Yashirin — umumiy hisobotga kirmaydi';
/** An added brigade shown in reports: in-app report and dashboard only, never Excel or core totals. */
export const EXTRA_BRIGADE_NOTE = "Qo'shimcha — Excel va jamiga kirmaydi";

export function addedBrigadeNote(shown: boolean): string {
  return shown ? EXTRA_BRIGADE_NOTE : TEST_BRIGADE_NOTE;
}

/** Dashboard series exist for core brigades only. */
export const BRIGADE_CHART_COLORS: Record<CoreBrigadeNumber, string> = {
  1: 'var(--brigade-1)',
  2: 'var(--brigade-2)',
  3: 'var(--brigade-3)',
  4: 'var(--brigade-4)',
};
