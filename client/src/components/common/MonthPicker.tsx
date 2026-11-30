import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MONTH_NAMES, addMonths, monthLabel, type YearMonth } from '@/lib/dates';
import { cn } from '@/lib/utils';

type Props = {
  value: YearMonth;
  onChange: (value: YearMonth) => void;
};

export function MonthPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(value.year);

  return (
    <div className="inline-flex items-center gap-1">
      <Button variant="outline" size="icon-lg" className="size-11 lg:size-9" aria-label="Oldingi oy" onClick={() => onChange(addMonths(value, -1))}>
        <ChevronLeft />
      </Button>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setViewYear(value.year);
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="outline" size="lg" className="h-11 min-w-40 justify-center font-medium lg:h-9">
            <CalendarDays className="text-muted-foreground" />
            {monthLabel(value)}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72" align="center">
          <div className="mb-2 flex items-center justify-between">
            <Button variant="ghost" size="icon-sm" aria-label="Oldingi yil" onClick={() => setViewYear((y) => y - 1)}>
              <ChevronLeft />
            </Button>
            <span className="num font-semibold">{viewYear}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Keyingi yil" onClick={() => setViewYear((y) => y + 1)}>
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_NAMES.map((name, index) => {
              const selected = value.year === viewYear && value.month === index + 1;
              return (
                <Button
                  key={name}
                  variant={selected ? 'default' : 'ghost'}
                  size="sm"
                  className={cn('h-9', !selected && 'text-foreground')}
                  onClick={() => {
                    onChange({ year: viewYear, month: index + 1 });
                    setOpen(false);
                  }}
                >
                  {name}
                </Button>
              );
            })}
          </div>
        </PopoverContent>
      </Popover>
      <Button variant="outline" size="icon-lg" className="size-11 lg:size-9" aria-label="Keyingi oy" onClick={() => onChange(addMonths(value, 1))}>
        <ChevronRight />
      </Button>
    </div>
  );
}
