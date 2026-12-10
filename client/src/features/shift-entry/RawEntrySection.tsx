import { FlaskConical } from 'lucide-react';
import { OverNorm } from '@/components/common/OverNorm';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useT } from '@/i18n/store';
import { formatNumber, percentDelta } from '@/lib/format';
import { DAILY_SECTION_LABELS } from '@/lib/labels';
import { numericValue, type QtyFormValues } from '@/lib/qtyForm';
import type { DailySection, RawMaterialDto } from '@/lib/types';
import { cn } from '@/lib/utils';
import { EntryRow } from './EntryRow';

type Props = {
  raws: RawMaterialDto[];
  values: QtyFormValues;
  onChange: (id: string, value: string) => void;
  readOnly: boolean;
  shiftTons: number;
};

const SECTIONS: DailySection[] = ['stone', 'chemical', 'utility', 'product'];

function PerTon({ raw, qty, tons }: { raw: RawMaterialDto; qty: number; tons: number }) {
  const t = useT();
  if (qty === 0 || tons === 0) return <span className="text-xs text-muted-foreground">—</span>;
  const perTon = qty / tons;
  const delta = raw.normDisplay === 'number' ? percentDelta(perTon, raw.norm) : null;
  const isOver = delta !== null && delta > 0;
  return (
    <div className="num text-xs leading-tight">
      <div className={cn('flex items-center justify-end gap-1.5 font-medium', isOver ? 'text-destructive' : 'text-foreground')}>
        {isOver && <OverNorm delta={delta} />}
        {formatNumber(perTon, 2)}
      </div>
      <div className="text-muted-foreground">{t('unit.perTon', { unit: raw.unit })}</div>
    </div>
  );
}

export function RawEntrySection({ raws, values, onChange, readOnly, shiftTons }: Props) {
  const t = useT();
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b py-4">
        <CardTitle className="flex items-center gap-2">
          <FlaskConical className="size-4 text-primary" aria-hidden /> {t('entry.raws')}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {SECTIONS.map((section) => {
          const rows = raws.filter((r) => (r.dailySection ?? r.section) === section);
          if (rows.length === 0) return null;
          return (
            <section key={section} aria-label={DAILY_SECTION_LABELS[section]}>
              <h3 className="bg-muted/60 px-3 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-4">
                {DAILY_SECTION_LABELS[section]}
              </h3>
              <ul className="divide-y">
                {rows.map((r) => (
                  <EntryRow
                    key={r.id}
                    id={r.id}
                    name={r.name}
                    meta={
                      r.norm !== null && r.normDisplay === 'number'
                        ? t('entry.normLine', { norm: formatNumber(r.norm, 3), unit: r.unit })
                        : t('entry.unitLine', { unit: r.unit })
                    }
                    unit={r.unit}
                    value={values[r.id] ?? ''}
                    onChange={(v) => onChange(r.id, v)}
                    readOnly={readOnly}
                    aside={<PerTon raw={r} qty={numericValue(values, r.id)} tons={shiftTons} />}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
