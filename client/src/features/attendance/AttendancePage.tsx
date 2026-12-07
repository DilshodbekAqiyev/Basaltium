import { Download, Pencil, Printer, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { errorMessage } from '@/lib/api';
import { ATTENDANCE_CODE, ATTENDANCE_OPTIONS, attendanceStyle, attendanceTotals } from '@/lib/attendance';
import { WEEKDAY_SHORT, currentYearMonth, isoDate, todayYmd, weekdayIndex } from '@/lib/dates';
import { BRIGADE_NUMBERS, type AttendanceWorkerDto, type BrigadeNumber } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useAttendance } from './api';
import { downloadAttendanceSheet, printAttendanceSheet } from './attendanceSheet';
import { CellDialog } from './CellDialog';
import { WorkerDialog } from './WorkerDialog';

type CellTarget = { worker: AttendanceWorkerDto; date: string };
type WorkerTarget = { worker?: AttendanceWorkerDto };

const STICKY = 'sticky left-0 z-10 bg-card';

export default function AttendancePage() {
  const { user } = useAuth();
  const ownBrigade = user.role === 'brigadier' ? user.brigade : null;
  const [ym, setYm] = useState(currentYearMonth);
  const [picked, setPicked] = useState<BrigadeNumber>(user.brigade ?? 1);
  const brigade = ownBrigade ?? picked;
  const [cellTarget, setCellTarget] = useState<CellTarget | null>(null);
  const [workerTarget, setWorkerTarget] = useState<WorkerTarget | null>(null);

  const { data, isLoading, error, refetch } = useAttendance({ ...ym, brigade });
  const today = todayYmd();
  // Known from the role before the sheet loads (a brigadier only ever sees the own brigade); the server decides anyway.
  const canEdit = data?.canEdit ?? (user.role === 'superadmin' || user.role === 'brigadier');
  const days = Array.from({ length: data?.days ?? 0 }, (_, i) => i + 1);
  const hasWorkers = (data?.workers.length ?? 0) > 0;
  const [busy, setBusy] = useState(false);

  const exportSheet = async (kind: 'excel' | 'print') => {
    const filter = { ...ym, brigade };
    setBusy(true);
    try {
      if (kind === 'excel') await downloadAttendanceSheet(filter);
      else if (!(await printAttendanceSheet(filter))) toast.error('Chop oynasi ochilmadi. Brauzerda qalqib chiquvchi oynalarga ruxsat bering.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Tabel"
        description="Xodimlarning kelgan, kelmagan va javob so'ragan kunlari hamda ishlagan soatlari"
        actions={
          // The buttons are always rendered (disabled until the sheet loads) and the month picker comes last, so nothing
          // shifts while the sheet loads or the month changes.
          <>
            <Button variant="outline" disabled={busy || !hasWorkers} onClick={() => void exportSheet('excel')}>
              <Download />
              Excel
            </Button>
            <Button variant="outline" disabled={busy || !hasWorkers} onClick={() => void exportSheet('print')}>
              <Printer />
              Chop etish
            </Button>
            {canEdit && (
              <Button onClick={() => setWorkerTarget({})}>
                <UserPlus />
                Xodim qo'shish
              </Button>
            )}
            <MonthPicker value={ym} onChange={setYm} />
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {ownBrigade === null ? (
          BRIGADE_NUMBERS.map((n) => (
            <Button key={n} variant={n === brigade ? 'default' : 'outline'} size="sm" onClick={() => setPicked(n)}>
              {n}-brigada
            </Button>
          ))
        ) : (
          <BrigadeChip brigade={ownBrigade} />
        )}
        <div className="ml-auto flex flex-wrap gap-2 text-xs">
          {ATTENDANCE_OPTIONS.map((o) => (
            <span key={o.status} className="inline-flex items-center gap-1.5">
              <span className={cn('inline-flex size-5 items-center justify-center rounded font-bold', attendanceStyle(o.status))}>{o.code}</span>
              {o.label}
            </span>
          ))}
        </div>
      </div>

      {isLoading && <TableSkeleton rows={8} cols={8} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && data.workers.length === 0 && (
        <EmptyState
          title="Xodimlar ro'yxati bo'sh"
          description={canEdit ? "«Xodim qo'shish» tugmasi bilan brigada xodimlarini kiriting" : "Brigadir hali xodim kiritmagan"}
        />
      )}

      {data && data.workers.length > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-muted/50 text-xs text-muted-foreground">
                <th className={cn(STICKY, 'min-w-56 px-3 py-2 text-left font-medium')}>F.I.O / Lavozimi</th>
                {days.map((d) => {
                  const date = isoDate(ym.year, ym.month, d);
                  const weekend = weekdayIndex(date) >= 5;
                  return (
                    <th key={d} className={cn('min-w-9 px-0.5 py-1 text-center font-medium', weekend && 'text-red-600 dark:text-red-400')}>
                      <div className="num">{d}</div>
                      <div className="text-[10px] font-normal">{WEEKDAY_SHORT[weekdayIndex(date)]}</div>
                    </th>
                  );
                })}
                <th className="px-2 text-center font-medium">Kun</th>
                <th className="px-2 text-center font-medium">Soat</th>
                <th className="px-2 text-center font-medium">Tun</th>
                <th className="px-2 text-center font-medium">Yo'q</th>
                <th className="px-2 text-center font-medium">Javob</th>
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
                          <Button variant="ghost" size="icon-sm" aria-label="Xodimni o'zgartirish" onClick={() => setWorkerTarget({ worker })}>
                            <Pencil />
                          </Button>
                        )}
                      </div>
                    </td>
                    {days.map((d) => {
                      const date = isoDate(ym.year, ym.month, d);
                      const cell = worker.marks[d];
                      const clickable = canEdit && date <= today;
                      return (
                        <td key={d} className="p-0.5 text-center">
                          <button
                            type="button"
                            disabled={!clickable}
                            aria-label={`${worker.fullName}, ${d}-kun`}
                            onClick={() => setCellTarget({ worker, date })}
                            className={cn(
                              'flex h-9 w-full min-w-8 flex-col items-center justify-center rounded text-xs font-semibold leading-tight',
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
      {workerTarget && <WorkerDialog brigade={brigade} worker={workerTarget.worker} onOpenChange={(open) => !open && setWorkerTarget(null)} />}
    </div>
  );
}
