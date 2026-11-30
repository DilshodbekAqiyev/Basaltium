import { useNow } from '@/hooks/useNow';
import { WEEKDAY_SHORT, daysInMonth, isoDate, todayYmd, weekdayIndex, type YearMonth } from '@/lib/dates';
import type { BrigadeNumber, ScheduleAssignment, Shift } from '@/lib/types';
import { cn } from '@/lib/utils';
import { ShiftSlot } from './ShiftSlot';

type Props = {
  ym: YearMonth;
  assignments: ScheduleAssignment[];
  editable: boolean;
  highlightBrigade: BrigadeNumber | null;
  onAssign: (date: string, shift: Shift, brigade: BrigadeNumber | null) => void;
};

export function ScheduleGrid({ ym, assignments, editable, highlightBrigade, onAssign }: Props) {
  const now = useNow(60_000);
  const lookup = new Map(assignments.map((a) => [`${a.date}|${a.shift}`, a.brigade]));
  const total = daysInMonth(ym.year, ym.month);
  const offset = weekdayIndex(isoDate(ym.year, ym.month, 1));
  const today = todayYmd(now);
  const cells: (string | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: total }, (_, i) => isoDate(ym.year, ym.month, i + 1)),
  ];

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b bg-muted/60 text-center text-xs font-semibold text-muted-foreground">
        {WEEKDAY_SHORT.map((d, i) => (
          <div key={d} className={cn('py-2', i === 6 && 'text-destructive')}>
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((date, index) =>
          date === null ? (
            <div key={`empty-${index}`} className="min-h-20 border-r border-b bg-muted/20 last:border-r-0" aria-hidden />
          ) : (
            <div
              key={date}
              className={cn('flex min-h-20 flex-col gap-1 border-b p-1 sm:min-h-24 sm:p-1.5', (index + 1) % 7 !== 0 && 'border-r', date === today && 'bg-primary/8')}
            >
              <div className={cn('num text-xs font-semibold', date === today ? 'text-primary' : 'text-muted-foreground')}>
                {Number(date.slice(8))}
              </div>
              {(['day', 'night'] as const).map((shift) => (
                <ShiftSlot
                  key={shift}
                  date={date}
                  shift={shift}
                  brigade={lookup.get(`${date}|${shift}`) ?? null}
                  editable={editable}
                  highlightBrigade={highlightBrigade}
                  onAssign={(brigade) => onAssign(date, shift, brigade)}
                />
              ))}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
