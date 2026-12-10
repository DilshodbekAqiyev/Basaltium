import { Check, Moon, Sun, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { formatDateLong } from '@/lib/dates';
import { SHIFT_LABELS, brigadeStyle } from '@/lib/labels';
import type { BrigadeNumber, Shift } from '@/lib/types';
import { cn } from '@/lib/utils';

type Props = {
  date: string;
  shift: Shift;
  brigade: BrigadeNumber | null;
  editable: boolean;
  highlightBrigade: BrigadeNumber | null;
  onAssign: (brigade: BrigadeNumber | null) => void;
};

function SlotChip({ shift, brigade, dimmed, highlighted }: { shift: Shift; brigade: BrigadeNumber | null; dimmed: boolean; highlighted: boolean }) {
  const { byNumber } = useBrigades();
  const Icon = shift === 'day' ? Sun : Moon;
  return (
    <span
      className={cn(
        'flex h-6 w-full items-center gap-1 rounded-md border px-1 text-[11px] font-medium sm:h-7 sm:px-1.5 sm:text-xs',
        brigade === null ? 'border-dashed text-muted-foreground' : brigadeStyle(brigade).chip,
        dimmed && 'opacity-40',
        highlighted && 'ring-2 ring-offset-1 ring-offset-card',
        highlighted && brigade !== null && brigadeStyle(brigade).ring,
      )}
    >
      <Icon className="size-3 shrink-0 opacity-70" aria-hidden />
      <span className="truncate">{brigade === null ? '—' : byNumber(brigade).code}</span>
      <span className="hidden truncate font-normal opacity-80 xl:inline">{brigade === null ? '' : byNumber(brigade).name}</span>
    </span>
  );
}

export function ShiftSlot({ date, shift, brigade, editable, highlightBrigade, onAssign }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { coreBrigades: brigades } = useBrigades();
  const dimmed = highlightBrigade !== null && brigade !== highlightBrigade;
  const highlighted = highlightBrigade !== null && brigade === highlightBrigade;
  const label = t('sch.slotLabel', {
    date: formatDateLong(date),
    shift: SHIFT_LABELS[shift],
    value: brigade === null ? t('sch.unassigned') : t('brigade.number', { number: brigade }),
  });

  if (!editable) {
    return (
      <div>
        <span className="sr-only">{label}</span>
        <span aria-hidden>
          <SlotChip shift={shift} brigade={brigade} dimmed={dimmed} highlighted={highlighted} />
        </span>
      </div>
    );
  }

  const choose = (next: BrigadeNumber | null) => {
    setOpen(false);
    if (next !== brigade) onAssign(next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t('sch.slotChange', { label })} className="block w-full rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <SlotChip shift={shift} brigade={brigade} dimmed={false} highlighted={false} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-2" align="start">
        <p className="px-2 pt-1 pb-2 text-xs text-muted-foreground">
          {formatDateLong(date)} · {SHIFT_LABELS[shift]}
        </p>
        <div className="grid gap-1">
          {brigades.map((b) => (
            <Button key={b.number} variant="ghost" className="h-9 justify-start" onClick={() => choose(b.number)}>
              <span className={cn('size-2.5 rounded-full', brigadeStyle(b.number).dot)} aria-hidden />
              {b.name}
              {brigade === b.number && <Check className="ml-auto" />}
            </Button>
          ))}
          <Button variant="ghost" className="h-9 justify-start text-muted-foreground" onClick={() => choose(null)}>
            <X /> {t('sch.clear')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
