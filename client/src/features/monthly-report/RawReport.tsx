import { memo, useMemo } from 'react';
import { OverNorm } from '@/components/common/OverNorm';
import { t } from '@/i18n/store';
import { percentDelta } from '@/lib/format';
import { RAW_SECTION_LABELS } from '@/lib/labels';
import type { MonthReportDto, NormDisplay, RawRow, RawSubtotal } from '@/lib/types';
import { ReportGrid, type GridCell, type GridColumn, type GridRow, type GridValue } from './ReportGrid';
import { dayColumns } from './hideBrigades';

type Props = {
  report: MonthReportDto;
  warehouseCode: string;
  brigadeCodes: string[];
  /** 1-based brigade whose consumption only is listed; null lists every raw material. */
  brigade: number | null;
};

/** What a one-brigade view needs: its index in the per-brigade arrays and the tons it produced. */
interface BrigadeView {
  index: number;
  tons: number;
}

const perTonOf = (amount: number, view: BrigadeView): number | null => (view.tons > 0 ? amount / view.tons : null);

function displayed(value: number | null, mode: NormDisplay): GridValue {
  if (mode === 'dash') return '—';
  if (mode === 'blank') return '';
  return value;
}

function perTonCell(perTon: number | null, norm: number | null, mode: NormDisplay): GridCell {
  const value = displayed(perTon, mode);
  if (typeof value !== 'number' || norm === null || norm === 0 || mode !== 'number') return { value };
  const delta = percentDelta(value, norm);
  if (delta !== null && delta > 0) {
    return { value, className: 'bg-destructive/12 text-destructive', adornment: <OverNorm delta={delta} /> };
  }
  return { value, className: 'text-success-ink' };
}

/** The brigade columns a view shows: every brigade, or only the chosen one. */
const shownBrigades = <T,>(values: T[], view: BrigadeView | null): T[] => (view ? values.slice(view.index, view.index + 1) : values);

function itemRow(row: RawRow, view: BrigadeView | null): GridRow {
  const { item } = row;
  const stock = item.trackStock;
  const amount = view ? (row.byBrigade[view.index] ?? 0) : row.total;
  const perTon = view ? perTonOf(amount, view) : row.perTon;
  return {
    key: item.id,
    variant: 'item',
    label: item.name,
    sublabel: item.unit,
    days: row.days,
    cells: [
      displayed(item.norm, item.normDisplay),
      perTonCell(perTon, item.norm, item.perTonDisplay),
      stock ? row.opening : '',
      stock ? row.incoming : '',
      ...shownBrigades(row.byBrigade, view),
      amount,
      stock ? row.closing : '',
    ],
  };
}

function subtotalRow(sub: RawSubtotal, label: string, view: BrigadeView | null): GridRow {
  return {
    key: `sub-${sub.section}`,
    variant: 'subtotal',
    label,
    days: null,
    cells: [sub.norm, perTonCell(sub.perTon, sub.norm, 'number'), sub.opening, sub.incoming, ...shownBrigades(sub.byBrigade, view), sub.total, sub.closing],
  };
}

function buildColumns(brigadeCodes: string[], view: BrigadeView | null): GridColumn[] {
  const first = view ? view.index : 0;
  return [
    { key: 'norm', header: t('raw.norm'), title: t('raw.normTitle'), decimals: 3 },
    { key: 'perTon', header: t('raw.perTon'), title: t('raw.perTonTitle'), decimals: 3, emphasis: true },
    { key: 'opening', header: t('raw.opening'), title: t('raw.openingTitle') },
    { key: 'incoming', header: t('raw.incoming'), title: t('raw.incomingTitle') },
    ...shownBrigades(brigadeCodes, view).map((code, i) => ({
      key: `b${first + i + 1}`,
      header: code,
      title: t('raw.brigadeTitle', { number: first + i + 1 }),
    })),
    { key: 'total', header: t('raw.total'), emphasis: true },
    { key: 'closing', header: t('raw.closing'), title: t('raw.closingTitle') },
  ];
}

/** A subtotal of just the listed raw materials, for one brigade's own view. */
function brigadeSubtotal(sub: RawSubtotal, shown: RawRow[], view: BrigadeView): RawSubtotal {
  const sum = (pick: (r: RawRow) => number): number => shown.reduce((acc, r) => acc + pick(r), 0);
  const total = sum((r) => r.byBrigade[view.index] ?? 0);
  const byBrigade = sub.byBrigade.map((_, i) => sum((r) => r.byBrigade[i] ?? 0));
  return {
    ...sub,
    byBrigade,
    total,
    perTon: perTonOf(total, view),
    opening: sum((r) => (r.item.trackStock ? r.opening : 0)),
    incoming: sum((r) => (r.item.trackStock ? r.incoming : 0)),
    closing: sum((r) => (r.item.trackStock ? r.closing : 0)),
  };
}

function buildRows(report: MonthReportDto, brigade: number | null): GridRow[] {
  const view: BrigadeView | null = brigade === null ? null : { index: brigade - 1, tons: report.brigadeProductionTons[brigade - 1] ?? 0 };
  const rows: GridRow[] = [];
  for (const section of report.rawSections) {
    const shown = view ? section.rows.filter((r) => (r.byBrigade[view.index] ?? 0) !== 0) : section.rows;
    if (shown.length === 0) continue;
    rows.push({ key: `sec-${section.section}`, variant: 'section', label: RAW_SECTION_LABELS[section.section], cells: [], days: null });
    rows.push(...shown.map((r) => itemRow(r, view)));
    if (section.subtotal) {
      const sub = view ? brigadeSubtotal(section.subtotal, shown, view) : section.subtotal;
      rows.push(subtotalRow(sub, t('report.subtotal', { name: RAW_SECTION_LABELS[section.section].toLowerCase() }), view));
    }
  }
  return rows;
}

function RawReportImpl({ report, warehouseCode, brigadeCodes, brigade }: Props) {
  // A brigade hidden from the report has no column to filter by, so its view falls back to everything.
  const ownBrigade = brigade !== null && brigadeCodes[brigade - 1] !== undefined ? brigade : null;
  const columns = useMemo(() => buildColumns(brigadeCodes, ownBrigade === null ? null : { index: ownBrigade - 1, tons: 0 }), [brigadeCodes, ownBrigade]);
  const rows = useMemo(() => buildRows(report, ownBrigade), [report, ownBrigade]);
  const { dayCodes, dayIndexes } = useMemo(() => dayColumns(warehouseCode, brigadeCodes, ownBrigade), [warehouseCode, brigadeCodes, ownBrigade]);

  return (
    <ReportGrid
      caption={t('report.rawCaption')}
      year={report.year}
      month={report.month}
      days={report.days}
      columns={columns}
      dayCodes={dayCodes}
      dayIndexes={dayIndexes}
      rows={rows}
    />
  );
}

export const RawReport = memo(RawReportImpl);
