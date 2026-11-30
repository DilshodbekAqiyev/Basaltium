import { memo, useMemo } from 'react';
import { OverNorm } from '@/components/common/OverNorm';
import { percentDelta } from '@/lib/format';
import { RAW_SECTION_LABELS } from '@/lib/labels';
import type { MonthReportDto, NormDisplay, RawRow, RawSubtotal } from '@/lib/types';
import { ReportGrid, type GridCell, type GridColumn, type GridRow, type GridValue } from './ReportGrid';

type Props = {
  report: MonthReportDto;
  warehouseCode: string;
  brigadeCodes: string[];
};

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

function itemRow(row: RawRow): GridRow {
  const { item } = row;
  const stock = item.trackStock;
  return {
    key: item.id,
    variant: 'item',
    label: item.name,
    sublabel: item.unit,
    days: row.days,
    cells: [
      displayed(item.norm, item.normDisplay),
      perTonCell(row.perTon, item.norm, item.perTonDisplay),
      stock ? row.opening : '',
      stock ? row.incoming : '',
      ...row.byBrigade,
      row.total,
      stock ? row.closing : '',
    ],
  };
}

function subtotalRow(sub: RawSubtotal, label: string): GridRow {
  return {
    key: `sub-${sub.section}`,
    variant: 'subtotal',
    label,
    days: null,
    cells: [sub.norm, perTonCell(sub.perTon, sub.norm, 'number'), sub.opening, sub.incoming, ...sub.byBrigade, sub.total, sub.closing],
  };
}

function buildColumns(brigadeCodes: string[]): GridColumn[] {
  return [
    { key: 'norm', header: "Me'yor", title: "1 tonnaga me'yor", decimals: 3 },
    { key: 'perTon', header: '1 tn ga', title: '1 tonnaga haqiqiy sarf', decimals: 3, emphasis: true },
    { key: 'opening', header: 'Oy boshi', title: 'Oy boshidagi qoldiq' },
    { key: 'incoming', header: 'Kirim', title: 'Oy davomidagi kirim (КИРИМ)' },
    ...brigadeCodes.map((code, i) => ({ key: `b${i + 1}`, header: code, title: `${i + 1}-brigada sarfi` })),
    { key: 'total', header: 'Jami sarf', emphasis: true },
    { key: 'closing', header: 'Oy oxiri', title: 'Oy oxiridagi qoldiq' },
  ];
}

function buildRows(report: MonthReportDto): GridRow[] {
  const rows: GridRow[] = [];
  for (const section of report.rawSections) {
    if (section.rows.length === 0) continue;
    rows.push({ key: `sec-${section.section}`, variant: 'section', label: RAW_SECTION_LABELS[section.section], cells: [], days: null });
    rows.push(...section.rows.map(itemRow));
    if (section.subtotal) rows.push(subtotalRow(section.subtotal, `Jami: ${RAW_SECTION_LABELS[section.section].toLowerCase()}`));
  }
  return rows;
}

function RawReportImpl({ report, warehouseCode, brigadeCodes }: Props) {
  const columns = useMemo(() => buildColumns(brigadeCodes), [brigadeCodes]);
  const rows = useMemo(() => buildRows(report), [report]);
  const dayCodes = useMemo(() => [warehouseCode, ...brigadeCodes], [warehouseCode, brigadeCodes]);

  return (
    <ReportGrid
      caption="Xom ashyo oylik hisoboti"
      year={report.year}
      month={report.month}
      days={report.days}
      columns={columns}
      dayCodes={dayCodes}
      rows={rows}
    />
  );
}

export const RawReport = memo(RawReportImpl);
