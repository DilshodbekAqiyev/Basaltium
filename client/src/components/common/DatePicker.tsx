import { CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { enUS } from 'react-day-picker/locale/en-US';
import { ru } from 'react-day-picker/locale/ru';
import { uz } from 'react-day-picker/locale/uz';
import { uzCyrl } from 'react-day-picker/locale/uz-Cyrl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useLanguage, useT, type Language } from '@/i18n/store';
import { formatDateLong, fromYmd, toYmd } from '@/lib/dates';
import { cn } from '@/lib/utils';

const CALENDAR_LOCALES: Record<Language, typeof uz> = { uz, uzc: uzCyrl, ru, en: enUS };

type Props = {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  className?: string;
  /** Show previous/next day buttons around the picker. */
  withStepper?: boolean;
};

function shiftDay(date: string, delta: number): string {
  const d = fromYmd(date);
  d.setDate(d.getDate() + delta);
  return toYmd(d);
}

export function DatePicker({ value, onChange, id, className, withStepper = false }: Props) {
  const t = useT();
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);

  const picker = (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} variant="outline" size="lg" className={cn('h-11 justify-start font-medium', className)}>
          <CalendarIcon className="text-muted-foreground" />
          {formatDateLong(value)}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          locale={CALENDAR_LOCALES[language]}
          weekStartsOn={1}
          selected={fromYmd(value)}
          defaultMonth={fromYmd(value)}
          onSelect={(date) => {
            if (date) {
              onChange(toYmd(date));
              setOpen(false);
            }
          }}
        />
      </PopoverContent>
    </Popover>
  );

  if (!withStepper) return picker;
  return (
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon-lg" className="size-11" aria-label={t('datePicker.prevDay')} onClick={() => onChange(shiftDay(value, -1))}>
        <ChevronLeft />
      </Button>
      {picker}
      <Button variant="outline" size="icon-lg" className="size-11" aria-label={t('datePicker.nextDay')} onClick={() => onChange(shiftDay(value, 1))}>
        <ChevronRight />
      </Button>
    </div>
  );
}
