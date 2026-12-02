import { CalendarClock, Lock, ShieldAlert, UserPen } from 'lucide-react';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/States';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades, useCatalog } from '@/hooks/useReference';
import { formatDateTime } from '@/lib/dates';
import { addedBrigadeNote } from '@/lib/labels';
import { isCoreBrigade, type ShiftReportDto } from '@/lib/types';
import { useShiftReport } from './api';
import { ShiftForm } from './ShiftForm';
import { ShiftSheetActions } from './ShiftSheetActions';
import { ShiftFormSkeleton } from './ShiftFormSkeleton';
import { ShiftSelector } from './ShiftSelector';
import { useShiftParams } from './useShiftParams';

function ReportStatus({ report }: { report: ShiftReportDto }) {
  const { byNumber } = useBrigades();
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden /> Jadval bo'yicha:
          <BrigadeChip brigade={report.scheduledBrigade} />
        </span>
        <span className="inline-flex items-center gap-1.5">
          <UserPen className="size-3.5" aria-hidden />
          {report.updatedAt
            ? `Oxirgi o'zgarish: ${formatDateTime(report.updatedAt)}${report.updatedBy ? ` · ${report.updatedBy}` : ''}`
            : 'Hali kiritilmagan'}
        </span>
        {!isCoreBrigade(report.brigade) && <Badge variant="outline">{addedBrigadeNote(byNumber(report.brigade).shown)}</Badge>}
        {report.locked && (
          <Badge variant="secondary">
            <Lock /> Oy yopilgan
          </Badge>
        )}
      </div>
      {!report.canEdit && (
        <Alert>
          <ShieldAlert />
          <AlertTitle>Faqat ko'rish rejimi</AlertTitle>
          <AlertDescription>{report.reason ?? "Bu smenani tahrirlash huquqingiz yo'q."}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export default function ShiftEntryPage() {
  const { user, isSuperadmin } = useAuth();
  const { ref, setRef, isLoading: paramsLoading } = useShiftParams();
  const catalog = useCatalog();
  const report = useShiftReport(ref);

  if (!isSuperadmin && user.brigade === null) {
    return (
      <EmptyState
        title="Brigada biriktirilmagan"
        description="Hisobot kiritish uchun administrator profilingizga brigada biriktirishi kerak."
      />
    );
  }

  const raws = catalog.data?.raws.filter((r) => r.active) ?? [];
  // Test-only grades belong to test-brigade shifts; the server refuses them on core shifts.
  const isTestShift = report.data ? !isCoreBrigade(report.data.brigade) : false;
  const products = catalog.data?.products.filter((p) => p.active && (isTestShift || !p.testOnly)) ?? [];
  const error = catalog.error ?? report.error;

  return (
    <div>
      <PageHeader
        title="Smena hisoboti"
        description="Smena davomida sarflangan xom ashyo va ishlab chiqarilgan pachkalarni kiriting."
      />
      {ref && <ShiftSelector value={ref} onChange={setRef} canPickBrigade={isSuperadmin} />}
      <div className="mt-4">
        {!error && (paramsLoading || catalog.isLoading || report.isLoading) && <ShiftFormSkeleton />}
        {error && (
          <ErrorState
            error={error}
            onRetry={() => {
              void catalog.refetch();
              void report.refetch();
            }}
          />
        )}
        {report.data && catalog.data && (
          <>
            <ReportStatus report={report.data} />
            {report.data.updatedAt && (
              <ShiftSheetActions shiftRef={{ date: report.data.date, shift: report.data.shift, brigade: report.data.brigade }} />
            )}
            <ShiftForm
              key={`${report.data.date}|${report.data.shift}|${report.data.brigade}`}
              report={report.data}
              raws={raws}
              products={products}
            />
          </>
        )}
      </div>
    </div>
  );
}
