import { CalendarCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ATTENDANCE_OPTIONS, DEFAULT_SHIFT_HOURS, attendanceStyle } from '@/lib/attendance';
import { addDaysYmd, formatDateLong, todayYmd, parseYmd } from '@/lib/dates';
import type { AttendanceCell, AttendanceMarkInput, AttendanceSheetDto, AttendanceStatus, AttendanceWorkerDto, BrigadeNumber } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useSaveMarks } from './api';

type Props = {
  sheet: AttendanceSheetDto;
  brigade: BrigadeNumber;
  date: string;
  canEdit: boolean;
  onDateChange: (date: string) => void;
};

const isWorked = (status: AttendanceStatus | undefined): boolean => status === 'day' || status === 'night';

type RowProps = {
  worker: AttendanceWorkerDto;
  day: number;
  editable: boolean;
  onSave: (worker: string, status: AttendanceStatus | null, hours: number | null) => void;
};

/** One worker of the chosen day: tap a status to mark it (tap it again to clear), edit the hours when he worked. */
function DayRow({ worker, day, editable, onSave }: RowProps) {
  const t = useT();
  const server = worker.marks[day];
  // Shown at once; the parent remounts the row with the server's value once it differs.
  const [cell, setCell] = useState<AttendanceCell | undefined>(server);
  const [hours, setHours] = useState(String(server?.hours ?? DEFAULT_SHIFT_HOURS));

  const pick = (status: AttendanceStatus) => {
    if (cell?.status === status) {
      setCell(undefined);
      onSave(worker.id, null, null);
      return;
    }
    const worked = isWorked(status);
    const kept = isWorked(cell?.status) ? (cell?.hours ?? DEFAULT_SHIFT_HOURS) : DEFAULT_SHIFT_HOURS;
    setCell({ status, hours: worked ? kept : 0 });
    setHours(String(kept));
    onSave(worker.id, status, worked ? kept : null);
  };

  const commitHours = () => {
    if (!cell || !isWorked(cell.status)) return;
    const value = Number(hours.replace(',', '.'));
    if (!Number.isFinite(value) || value < 0 || value > 24) {
      setHours(String(cell.hours));
      return;
    }
    if (value === cell.hours) return;
    setCell({ ...cell, hours: value });
    onSave(worker.id, cell.status, value);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-3">
      <div className="min-w-0 flex-1 basis-52">
        <div className="font-medium leading-tight">{worker.fullName}</div>
        <div className="text-xs text-muted-foreground">{worker.position || '—'}</div>
      </div>
      <div className="flex items-center gap-1.5">
        {ATTENDANCE_OPTIONS.map((option) => {
          const active = cell?.status === option.status;
          return (
            <Button
              key={option.status}
              type="button"
              variant="outline"
              disabled={!editable}
              aria-pressed={active}
              aria-label={option.label}
              onClick={() => pick(option.status)}
              className={cn('h-12 min-w-14 flex-col gap-0 px-2 sm:min-w-20', active && cn(attendanceStyle(option.status), 'border-transparent ring-2 ring-ring'))}
            >
              <span className="text-base font-bold leading-none">{option.code}</span>
              <span className="hidden text-[10px] font-normal leading-tight sm:inline">{option.label}</span>
            </Button>
          );
        })}
      </div>
      <div className="flex w-24 items-center gap-1.5">
        {isWorked(cell?.status) ? (
          <>
            <Input
              inputMode="decimal"
              aria-label={t('att.hours')}
              className="h-12 w-16 text-center text-base"
              value={hours}
              disabled={!editable}
              onChange={(e) => setHours(e.target.value)}
              onBlur={commitHours}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            <span className="text-xs text-muted-foreground">{t('att.hoursUnit')}</span>
          </>
        ) : (
          <span className="w-full text-center text-xs text-muted-foreground">{cell ? '' : t('att.dayOff')}</span>
        )}
      </div>
    </div>
  );
}

/** The sheet of one day for quick marking on any screen: a big row per worker, plus "mark everyone" shortcuts. */
export function DayView({ sheet, brigade, date, canEdit, onDateChange }: Props) {
  const t = useT();
  const { day } = parseYmd(date);
  const today = todayYmd();
  const editable = canEdit && date <= today;
  const save = useSaveMarks(brigade);
  // Bumped after a failed save so every row shows what the server really holds.
  const [resetKey, setResetKey] = useState(0);

  const workers = sheet.workers.filter((w) => w.active || w.marks[day]);
  const count = (status: AttendanceStatus) => workers.filter((w) => w.marks[day]?.status === status).length;
  const unmarked = workers.filter((w) => w.active && !w.marks[day]);

  const send = async (marks: AttendanceMarkInput[]) => {
    try {
      await save.mutateAsync(marks);
    } catch (error) {
      toast.error(errorMessage(error));
      setResetKey((k) => k + 1);
    }
  };

  const saveOne = (worker: string, status: AttendanceStatus | null, hours: number | null) => void send([{ worker, date, status, hours }]);
  const markAll = (status: AttendanceStatus) => void send(unmarked.map((w) => ({ worker: w.id, date, status, hours: null })));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon-lg" className="size-11" aria-label={t('datePicker.prevDay')} onClick={() => onDateChange(addDaysYmd(date, -1))}>
          <ChevronLeft />
        </Button>
        <div className="min-w-48 flex-1 text-center font-heading font-semibold sm:flex-none">{formatDateLong(date)}</div>
        <Button variant="outline" size="icon-lg" className="size-11" aria-label={t('datePicker.nextDay')} disabled={date >= today} onClick={() => onDateChange(addDaysYmd(date, 1))}>
          <ChevronRight />
        </Button>
        {date !== today && (
          <Button variant="ghost" className="h-11" onClick={() => onDateChange(today)}>
            <CalendarCheck />
            {t('report.today')}
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          {ATTENDANCE_OPTIONS.map((o) => (
            <span key={o.status} className="inline-flex items-center gap-1.5">
              <span className={cn('inline-flex size-6 items-center justify-center rounded text-xs font-bold', attendanceStyle(o.status))}>{o.code}</span>
              <span className="num font-semibold">{count(o.status)}</span>
            </span>
          ))}
          <span className="text-muted-foreground">{t('att.unmarked')} <span className="num font-semibold text-foreground">{unmarked.length}</span></span>
        </div>
      </div>

      {date > today && <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">{t('att.future')}</p>}

      {editable && unmarked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('att.markAll')}</span>
          <Button variant="outline" size="sm" className="h-9" disabled={save.isPending} onClick={() => markAll('day')}>
            {t('att.markAllDay')}
          </Button>
          <Button variant="outline" size="sm" className="h-9" disabled={save.isPending} onClick={() => markAll('night')}>
            {t('att.markAllNight')}
          </Button>
        </div>
      )}

      <div className="space-y-2">
        {workers.map((worker) => (
          <DayRow
            key={`${worker.id}|${date}|${worker.marks[day]?.status ?? ''}|${worker.marks[day]?.hours ?? ''}|${resetKey}`}
            worker={worker}
            day={day}
            editable={editable}
            onSave={saveOne}
          />
        ))}
      </div>
    </div>
  );
}
