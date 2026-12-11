import { CalendarDays, Download, ListChecks, Pencil, Printer, Send, UserPlus, Wallet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { NotifyDialog } from '@/features/telegram/NotifyDialog';
import { useTelegramStatus } from '@/features/telegram/api';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ATTENDANCE_CODE, ATTENDANCE_OPTIONS, attendanceStyle, attendanceTotals } from '@/lib/attendance';
import { WEEKDAY_SHORT, currentYearMonth, isoDate, parseYmd, todayYmd, weekdayIndex, type YearMonth } from '@/lib/dates';
import { BRIGADE_NUMBERS, type AttendanceWorkerDto, type BrigadeNumber } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAttendance } from './api';
import { downloadAttendanceSheet, printAttendanceSheet } from './attendanceSheet';
import { CellDialog } from './CellDialog';
import { DayView } from './DayView';
import { PayView } from './PayView';
import { WorkerDialog } from './WorkerDialog';

type CellTarget = { worker: AttendanceWorkerDto; date: string };
type WorkerTarget = { worker?: AttendanceWorkerDto };
type View = 'day' | 'month' | 'pay';

const STICKY = 'sticky left-0 z-10 bg-card';
const HEAD_CELL = 'sticky top-0 z-20 bg-muted';

export default function AttendancePage() {
  const t = useT();
  const { user } = useAuth();
  const ownBrigade = user.role === 'brigadier' ? user.brigade : null;
  // Known from the role before the sheet loads (a brigadier only ever sees the own brigade); the server decides anyway.
  const roleCanEdit = user.role === 'superadmin' || user.role === 'brigadier';
  // The chosen day also fixes the month; editors start on today's marking, viewers on the whole month.
  const [date, setDate] = useState(todayYmd);
  const [view, setView] = useState<View>(roleCanEdit ? 'day' : 'month');
  const [picked, setPicked] = useState<BrigadeNumber>(user.brigade ?? 1);
  const brigade = ownBrigade ?? picked;
  const [cellTarget, setCellTarget] = useState<CellTarget | null>(null);
  const [workerTarget, setWorkerTarget] = useState<WorkerTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const { data: telegramStatus } = useTelegramStatus();

  const { year, month } = parseYmd(date);
  const ym: YearMonth = { year, month };
  const { data, isLoading, error, refetch } = useAttendance({ ...ym, brigade });
  const today = todayYmd();
  const canEdit = data?.canEdit ?? roleCanEdit;
  const days = Array.from({ length: data?.days ?? 0 }, (_, i) => i + 1);
  const hasWorkers = (data?.workers.length ?? 0) > 0;

  const changeMonth = (next: YearMonth) => {
    const current = currentYearMonth();
    setDate(next.year === current.year && next.month === current.month ? today : isoDate(next.year, next.month, 1));
  };

  const exportSheet = async (kind: 'excel' | 'print') => {
    const filter = { ...ym, brigade };
    setBusy(true);
    try {
      if (kind === 'excel') await downloadAttendanceSheet(filter);
      else if (!(await printAttendanceSheet(filter))) toast.error(t('sheet.popupBlocked'));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={t('att.title')}
        description={t('att.description')}
        actions={
          // The buttons are always rendered (disabled until the sheet loads) and the month picker comes last, so nothing
          // shifts while the sheet loads or the month changes.
          <>
            <Button variant="outline" disabled={busy || !hasWorkers} onClick={() => void exportSheet('excel')}>
              <Download />
              {t('sheet.excel')}
            </Button>
            <Button variant="outline" disabled={busy || !hasWorkers} onClick={() => void exportSheet('print')}>
              <Printer />
              {t('sheet.print')}
            </Button>
            {canEdit && (
              <Button variant="outline" disabled={!hasWorkers || telegramStatus?.enabled === false} onClick={() => setNotifyOpen(true)}>
                <Send />
                {t('att.message')}
              </Button>
            )}
            {canEdit && (
              <Button onClick={() => setWorkerTarget({})}>
                <UserPlus />
                {t('att.addWorker')}
              </Button>
            )}
            <MonthPicker value={ym} onChange={changeMonth} />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {ownBrigade === null ? (
          BRIGADE_NUMBERS.map((n) => (
            <Button key={n} variant={n === brigade ? 'default' : 'outline'} size="sm" className="h-10 lg:h-8" onClick={() => setPicked(n)}>
              {t('brigade.number', { number: n })}
            </Button>
          ))
        ) : (
          <BrigadeChip brigade={ownBrigade} />
        )}
        <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label={t('att.viewGroup')}>
          <Button variant={view === 'day' ? 'default' : 'ghost'} size="sm" className="h-9 lg:h-7" aria-pressed={view === 'day'} onClick={() => setView('day')}>
            <ListChecks />
            {t('att.viewDay')}
          </Button>
          <Button variant={view === 'month' ? 'default' : 'ghost'} size="sm" className="h-9 lg:h-7" aria-pressed={view === 'month'} onClick={() => setView('month')}>
            <CalendarDays />
            {t('att.viewMonth')}
          </Button>
          {/* Wages exist only for the superadmin, the production director and the general director: the server sends them to nobody else. */}
          {data?.paySummary && (
            <Button variant={view === 'pay' ? 'default' : 'ghost'} size="sm" className="h-9 lg:h-7" aria-pressed={view === 'pay'} onClick={() => setView('pay')}>
              <Wallet />
              {t('att.viewPay')}
            </Button>
          )}
        </div>
        {view === 'month' && (
          <div className="ml-auto flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {ATTENDANCE_OPTIONS.map((o) => (
              <span key={o.status} className="inline-flex items-center gap-1.5">
                <span className={cn('inline-flex size-5 items-center justify-center rounded font-bold', attendanceStyle(o.status))}>{o.code}</span>
                {o.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {isLoading && <TableSkeleton rows={8} cols={view === 'day' ? 3 : 8} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && !hasWorkers && (
        <EmptyState
          title={t('att.emptyTitle')}
          description={canEdit ? t('att.emptyHintEdit') : t('att.emptyHintView')}
        />
      )}

      {data && hasWorkers && view === 'day' && <DayView sheet={data} brigade={brigade} date={date} canEdit={canEdit} onDateChange={setDate} />}

      {data && hasWorkers && view === 'pay' && data.paySummary && <PayView sheet={data} filter={{ ...ym, brigade }} />}

      {data && hasWorkers && view === 'month' && (
        <div className="max-h-[calc(100svh-15rem)] min-h-64 overflow-auto rounded-lg border bg-card">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className={cn(HEAD_CELL, 'left-0 z-30 min-w-44 px-3 py-2 text-left font-medium sm:min-w-56')}>{t('att.colWorker')}</th>
                {days.map((d) => {
                  const cellDate = isoDate(year, month, d);
                  const weekend = weekdayIndex(cellDate) >= 5;
                  return (
                    <th key={d} className={cn(HEAD_CELL, 'p-0 font-medium', cellDate === today && 'text-primary')}>
                      <button
                        type="button"
                        title={t('att.markDay')}
                        onClick={() => {
                          setDate(cellDate);
                          setView('day');
                        }}
                        className={cn('w-full min-w-10 px-0.5 py-1.5 text-center hover:bg-accent', weekend && 'text-red-600 dark:text-red-400', cellDate === today && 'bg-primary/10 font-bold')}
                      >
                        <div className="num">{d}</div>
                        <div className="text-[10px] font-normal">{WEEKDAY_SHORT[weekdayIndex(cellDate)]}</div>
                      </button>
                    </th>
                  );
                })}
                <th className={cn(HEAD_CELL, 'px-2 text-center font-medium')}>{t('att.colDays')}</th>
                <th className={cn(HEAD_CELL, 'px-2 text-center font-medium')}>{t('att.colHours')}</th>
                <th className={cn(HEAD_CELL, 'px-2 text-center font-medium')}>{t('att.colNights')}</th>
                <th className={cn(HEAD_CELL, 'px-2 text-center font-medium')}>{t('att.colAbsent')}</th>
                <th className={cn(HEAD_CELL, 'px-2 text-center font-medium')}>{t('att.colLeave')}</th>
              </tr>
            </thead>
            <tbody>
              {data.workers.map((worker, index) => {
                const totals = attendanceTotals(worker.marks);
                return (
                  <tr key={worker.id} className={cn('border-t', !worker.active && 'opacity-60')}>
                    <td className={cn(STICKY, 'px-3 py-1.5')}>
                      <div className="flex items-center gap-2">
                        <span className="num w-5 text-xs text-muted-foreground">{index + 1}</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{worker.fullName}</div>
                          <div className="truncate text-xs text-muted-foreground">{worker.position || '—'}</div>
                        </div>
                        {canEdit && worker.active && (
                          <Button variant="ghost" size="icon-sm" aria-label={t('att.editWorker')} onClick={() => setWorkerTarget({ worker })}>
                            <Pencil />
                          </Button>
                        )}
                      </div>
                    </td>
                    {days.map((d) => {
                      const cellDate = isoDate(year, month, d);
                      const cell = worker.marks[d];
                      const clickable = canEdit && cellDate <= today;
                      return (
                        <td key={d} className={cn('p-0.5 text-center', cellDate === today && 'bg-primary/5')}>
                          <button
                            type="button"
                            disabled={!clickable}
                            aria-label={t('att.cellLabel', { name: worker.fullName, day: d })}
                            onClick={() => setCellTarget({ worker, date: cellDate })}
                            className={cn(
                              'flex h-11 w-full min-w-10 flex-col items-center justify-center rounded text-sm font-semibold leading-tight',
                              cell ? attendanceStyle(cell.status) : 'text-muted-foreground/40',
                              clickable && 'hover:ring-2 hover:ring-ring',
                              !clickable && 'cursor-default',
                            )}
                          >
                            {cell ? ATTENDANCE_CODE[cell.status] : '·'}
                            {cell && (cell.status === 'day' || cell.status === 'night') && cell.hours !== 12 && (
                              <span className="num text-[10px] font-normal">{cell.hours}</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="num px-2 text-center font-semibold">{totals.days}</td>
                    <td className="num px-2 text-center font-semibold">{totals.hours}</td>
                    <td className="num px-2 text-center">{totals.nightDays}</td>
                    <td className="num px-2 text-center text-red-600 dark:text-red-400">{totals.absent || ''}</td>
                    <td className="num px-2 text-center text-amber-700 dark:text-amber-400">{totals.leave || ''}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {cellTarget && (
        <CellDialog
          key={`${cellTarget.worker.id}${cellTarget.date}`}
          brigade={brigade}
          workerId={cellTarget.worker.id}
          workerName={cellTarget.worker.fullName}
          date={cellTarget.date}
          cell={cellTarget.worker.marks[Number(cellTarget.date.slice(8))]}
          onOpenChange={(open) => !open && setCellTarget(null)}
        />
      )}
      {notifyOpen && data && (
        <NotifyDialog
          brigade={brigade}
          linked={data.workers.filter((w) => w.active && w.telegram).length}
          total={data.workers.filter((w) => w.active).length}
          onOpenChange={setNotifyOpen}
        />
      )}
      {workerTarget && <WorkerDialog brigade={brigade} worker={workerTarget.worker} onOpenChange={(open) => !open && setWorkerTarget(null)} />}
    </div>
  );
}
