import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { ATTENDANCE_OPTIONS, DEFAULT_SHIFT_HOURS, attendanceStyle } from '@/lib/attendance';
import { formatDateLong } from '@/lib/dates';
import type { AttendanceCell, AttendanceStatus, BrigadeNumber } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useSaveMarks } from './api';

type Props = {
  brigade: BrigadeNumber;
  workerId: string;
  workerName: string;
  date: string;
  cell: AttendanceCell | undefined;
  onOpenChange: (open: boolean) => void;
};

/** Sets one cell of the sheet: the status (came / did not come / leave / day off) and the hours worked. */
export function CellDialog({ brigade, workerId, workerName, date, cell, onOpenChange }: Props) {
  const t = useT();
  const [hours, setHours] = useState(String(cell?.hours ?? DEFAULT_SHIFT_HOURS));
  const save = useSaveMarks(brigade);
  const hoursValue = Number(hours.replace(',', '.'));
  const hoursInvalid = !Number.isFinite(hoursValue) || hoursValue < 0 || hoursValue > 24;

  const apply = (status: AttendanceStatus | null) => {
    const counts = status === 'day' || status === 'night';
    if (counts && hoursInvalid) return;
    save.mutate([{ worker: workerId, date, status, hours: counts ? hoursValue : null }], {
      onSuccess: () => onOpenChange(false),
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{workerName}</DialogTitle>
          <DialogDescription>{formatDateLong(date)}</DialogDescription>
        </DialogHeader>
        <Field id="cell-hours" label={t('att.hours')} help={t('att.hoursHelp')} error={hoursInvalid ? t('att.hoursErr') : undefined}>
          <Input id="cell-hours" inputMode="decimal" className="h-10" value={hours} onChange={(e) => setHours(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          {ATTENDANCE_OPTIONS.map((option) => (
            <Button
              key={option.status}
              type="button"
              variant="outline"
              disabled={save.isPending}
              className={cn('h-11 justify-start gap-2', cell?.status === option.status && 'ring-2 ring-ring')}
              onClick={() => apply(option.status)}
            >
              <span className={cn('inline-flex size-6 items-center justify-center rounded text-xs font-bold', attendanceStyle(option.status))}>{option.code}</span>
              {option.label}
            </Button>
          ))}
        </div>
        <Button type="button" variant="ghost" disabled={save.isPending || !cell} onClick={() => apply(null)}>
          {save.isPending && <Loader2 className="animate-spin" />}
          {t('att.clearMark')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
