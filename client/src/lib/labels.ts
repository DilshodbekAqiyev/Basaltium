import { labelMap } from '@/i18n/lazy';
import { t } from '@/i18n/store';
import { isCoreBrigade, type BrigadeNumber, type CoreBrigadeNumber, type NormDisplay, type DailySection, type ProductSection, type RawSection, type Role, type Shift } from './types';

// The label tables below are constants for their callers but read the current language's text on every access.
export const ROLE_LABELS: Record<Role, string> = labelMap('role', ['superadmin', 'brigadier', 'director', 'warehouse', 'ceo', 'hr', 'sales', 'spares']);

export const SHIFT_LABELS: Record<Shift, string> = labelMap('shift', ['day', 'night']);

export const SHIFT_SHORT: Record<Shift, string> = labelMap('shiftShort', ['day', 'night']);

export const RAW_SECTION_LABELS: Record<RawSection, string> = labelMap('section', ['stone', 'chemical', 'utility']);

export const DAILY_SECTION_LABELS: Record<DailySection, string> = labelMap('section', ['stone', 'chemical', 'utility', 'product']);

export const PRODUCT_SECTION_LABELS: Record<ProductSection, string> = labelMap('productSection', ['main', 'nk', 'sort2', 'sort3']);

export const NORM_DISPLAY_LABELS: Record<NormDisplay, string> = labelMap('normDisplay', ['number', 'dash', 'blank']);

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

/**
 * What an added (test) brigade means for the reports. Hidden: its figures stay out of every common page.
 * Shown: in-app report and dashboard only, never Excel or core totals.
 */
export function addedBrigadeNote(shown: boolean): string {
  return t(shown ? 'brigade.noteExtra' : 'brigade.noteHidden');
}

/** Dashboard series exist for core brigades only. */
export const BRIGADE_CHART_COLORS: Record<CoreBrigadeNumber, string> = {
  1: 'var(--brigade-1)',
  2: 'var(--brigade-2)',
  3: 'var(--brigade-3)',
  4: 'var(--brigade-4)',
};
