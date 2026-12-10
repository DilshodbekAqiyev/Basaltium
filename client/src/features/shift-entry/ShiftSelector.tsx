import { Moon, Sun } from 'lucide-react';
import { DatePicker } from '@/components/common/DatePicker';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { SHIFT_LABELS, SHIFT_SHORT, brigadeStyle } from '@/lib/labels';
import type { BrigadeNumber, Shift } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { ShiftRef } from './api';

type Props = {
  value: ShiftRef;
  onChange: (next: ShiftRef) => void;
  canPickBrigade: boolean;
};

export function ShiftSelector({ value, onChange, canPickBrigade }: Props) {
  const t = useT();
  const { brigades: allBrigades } = useBrigades();
  // Inactive test brigades accept no entries; the current selection stays listed so it still renders.
  const brigades = allBrigades.filter((b) => b.active || b.number === value.brigade);
  return (
    <div className="grid gap-4 rounded-xl border bg-card p-3 sm:grid-cols-2 sm:p-4 2xl:grid-cols-[auto_minmax(0,1fr)_auto] 2xl:items-end">
      <div className="grid gap-1.5">
        <Label htmlFor="shift-date">{t('entry.date')}</Label>
        <DatePicker id="shift-date" withStepper value={value.date} onChange={(date) => onChange({ ...value, date })} className="flex-1 md:w-52" />
      </div>
      <div className="grid min-w-0 gap-1.5 sm:col-span-2 2xl:order-none 2xl:col-span-1">
        <span className="text-sm font-medium" id="shift-toggle-label">
          {t('entry.shift')}
        </span>
        <ToggleGroup
          type="single"
          variant="outline"
          aria-labelledby="shift-toggle-label"
          value={value.shift}
          onValueChange={(next) => {
            if (next) onChange({ ...value, shift: next as Shift });
          }}
          className="w-full"
        >
          <ToggleGroupItem value="day" className="h-12 min-w-0 flex-1 shrink gap-2 data-[state=on]:bg-primary/15 data-[state=on]:text-foreground">
            <Sun className="text-primary" />
            <span className="truncate sm:hidden">{SHIFT_SHORT.day}</span>
            <span className="hidden truncate sm:inline">{SHIFT_LABELS.day}</span>
          </ToggleGroupItem>
          <ToggleGroupItem value="night" className="h-12 min-w-0 flex-1 shrink gap-2 data-[state=on]:bg-primary/15 data-[state=on]:text-foreground">
            <Moon className="text-brigade-2" />
            <span className="truncate sm:hidden">{SHIFT_SHORT.night}</span>
            <span className="hidden truncate sm:inline">{SHIFT_LABELS.night}</span>
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {canPickBrigade && (
        <div className="grid gap-1.5 sm:order-first sm:col-start-2 sm:row-start-1 2xl:order-none 2xl:col-start-auto 2xl:row-start-auto">
          <Label htmlFor="shift-brigade">{t('entry.brigade')}</Label>
          <Select value={String(value.brigade)} onValueChange={(v) => onChange({ ...value, brigade: Number(v) as BrigadeNumber })}>
            <SelectTrigger id="shift-brigade" className="h-11 w-full data-[size=default]:h-11 2xl:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {brigades.map((b) => (
                <SelectItem key={b.number} value={String(b.number)}>
                  <span className={cn('size-2 rounded-full', brigadeStyle(b.number).dot)} aria-hidden />
                  {b.name}
                  {b.test && <span className="text-xs text-muted-foreground">{t('entry.testTag')}</span>}
                  {b.brigadierName && <span className="text-muted-foreground">· {b.brigadierName}</span>}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
