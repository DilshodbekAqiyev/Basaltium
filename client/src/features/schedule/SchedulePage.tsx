import { Download, Printer } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades, useSettings } from '@/hooks/useReference';
import { ApiError, errorMessage } from '@/lib/api';
import { currentYearMonth, todayYmd } from '@/lib/dates';
import type { BrigadeNumber, Shift } from '@/lib/types';
import { downloadScheduleExport, useSchedule, useUpdateSchedule } from './api';
import { GenerateDialog } from './GenerateDialog';
import { printSchedule } from './printSchedule';
import { ScheduleGrid } from './ScheduleGrid';

export default function SchedulePage() {
  const { user, canViewAll, canEditSchedule } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const schedule = useSchedule(ym);
  const update = useUpdateSchedule();
  const settings = useSettings();
  const [isDownloading, setIsDownloading] = useState(false);
  // Only core brigades are scheduled; test brigades enter shifts without one.
  const { coreBrigades: brigades } = useBrigades();
  const assignments = schedule.data?.assignments ?? [];
  const highlight = canViewAll ? null : user.brigade;

  const handleAssign = (date: string, shift: Shift, brigade: BrigadeNumber | null) => {
    update.mutate([{ date, shift, brigade }], {
      onSuccess: () => toast.success('Jadval yangilandi'),
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const companyName = settings.data?.texts.companyName ?? '';

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      await downloadScheduleExport(ym);
    } catch (error) {
      // 401 is handled globally (redirect to /login); everything else is reported here.
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = () => {
    if (!printSchedule(companyName, ym, assignments, todayYmd())) toast.error("Chop etish oynasi bloklandi: brauzerda oynalarga ruxsat bering");
  };

  const counts = brigades.map((b) => ({ ...b, count: assignments.filter((a) => a.brigade === b.number).length }));

  return (
    <div>
      <PageHeader
        title="Smena jadvali"
        description={
          canEditSchedule
            ? "Smenani o'zgartirish uchun katakchani bosing."
            : canViewAll
              ? "Smena jadvali faqat ko'rish uchun."
              : "Sizning smenalaringiz ajratib ko'rsatilgan."
        }
        actions={
          <>
            <MonthPicker value={ym} onChange={setYm} />
            <Button type="button" variant="outline" size="lg" disabled={isDownloading || !schedule.data} onClick={() => void handleDownload()}>
              <Download /> Excel
            </Button>
            <Button type="button" variant="outline" size="lg" disabled={!schedule.data} onClick={handlePrint}>
              <Printer /> Chop etish
            </Button>
            {canEditSchedule && <GenerateDialog key={`${ym.year}-${ym.month}`} ym={ym} />}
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
        <ScheduleGrid ym={ym} assignments={assignments} editable={canEditSchedule} highlightBrigade={highlight} onAssign={handleAssign} />
      )}
    </div>
  );
}
