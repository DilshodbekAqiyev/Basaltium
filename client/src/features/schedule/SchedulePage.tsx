import { useState } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/States';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades } from '@/hooks/useReference';
import { errorMessage } from '@/lib/api';
import { currentYearMonth } from '@/lib/dates';
import type { BrigadeNumber, Shift } from '@/lib/types';
import { useSchedule, useUpdateSchedule } from './api';
import { GenerateDialog } from './GenerateDialog';
import { ScheduleGrid } from './ScheduleGrid';

export default function SchedulePage() {
  const { user, isSuperadmin } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const schedule = useSchedule(ym);
  const update = useUpdateSchedule();
  // Only core brigades are scheduled; test brigades enter shifts without one.
  const { coreBrigades: brigades } = useBrigades();
  const assignments = schedule.data?.assignments ?? [];
  const highlight = isSuperadmin ? null : user.brigade;

  const handleAssign = (date: string, shift: Shift, brigade: BrigadeNumber | null) => {
    update.mutate([{ date, shift, brigade }], {
      onSuccess: () => toast.success('Jadval yangilandi'),
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const counts = brigades.map((b) => ({ ...b, count: assignments.filter((a) => a.brigade === b.number).length }));

  return (
    <div>
      <PageHeader
        title="Smena jadvali"
        description={
          isSuperadmin ? "Smenani o'zgartirish uchun katakchani bosing." : "Sizning smenalaringiz ajratib ko'rsatilgan."
        }
        actions={
          <>
            <MonthPicker value={ym} onChange={setYm} />
            {isSuperadmin && <GenerateDialog key={`${ym.year}-${ym.month}`} ym={ym} />}
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {counts.map((b) => (
          <span key={b.number} className="inline-flex items-center gap-1.5">
            <BrigadeChip brigade={b.number} />
            <span className="num">{b.count} smena</span>
            {b.brigadierName && <span className="hidden sm:inline">· {b.brigadierName}</span>}
          </span>
        ))}
      </div>
      {schedule.isLoading && <Skeleton className="h-[32rem] rounded-xl" />}
      {schedule.error && <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />}
      {schedule.data && (
        <ScheduleGrid ym={ym} assignments={assignments} editable={isSuperadmin} highlightBrigade={highlight} onAssign={handleAssign} />
      )}
    </div>
  );
}
