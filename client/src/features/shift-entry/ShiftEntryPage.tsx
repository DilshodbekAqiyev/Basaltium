import { CalendarClock, Lock, ShieldAlert, UserPen } from 'lucide-react';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/States';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades, useCatalog } from '@/hooks/useReference';
import { hasMessage, translateKey, useT } from '@/i18n/store';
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
  const t = useT();
  const { byNumber } = useBrigades();
  return (
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock className="size-3.5" aria-hidden /> {t('entry.scheduled')}
          <BrigadeChip brigade={report.scheduledBrigade} />
        </span>
        <span className="inline-flex items-center gap-1.5">
          <UserPen className="size-3.5" aria-hidden />
          {report.updatedAt
            ? report.updatedBy
              ? t('entry.lastChangeBy', { time: formatDateTime(report.updatedAt), user: report.updatedBy })
              : t('entry.lastChange', { time: formatDateTime(report.updatedAt) })
            : t('entry.notEntered')}
        </span>
        {!isCoreBrigade(report.brigade) && <Badge variant="outline">{addedBrigadeNote(byNumber(report.brigade).shown)}</Badge>}
        {report.locked && (
          <Badge variant="secondary">
            <Lock /> {t('report.locked')}
          </Badge>
        )}
      </div>
      {!report.canEdit && (
        <Alert>
          <ShieldAlert />
          <AlertTitle>{t('entry.readOnly')}</AlertTitle>
          <AlertDescription>
            {report.reasonKey && hasMessage(report.reasonKey) ? translateKey(report.reasonKey, report.reasonParams ?? undefined) : (report.reason ?? t('entry.noEditRight'))}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export default function ShiftEntryPage() {
  const t = useT();
  const { user, canViewAll } = useAuth();
  const { ref, setRef, isLoading: paramsLoading } = useShiftParams();
  const catalog = useCatalog();
  const report = useShiftReport(ref);

  if (!canViewAll && user.brigade === null) {
    return (
      <EmptyState title={t('entry.noBrigade')} description={t('entry.noBrigadeHint')} />
    );
  }

  const raws = catalog.data?.raws.filter((r) => r.active) ?? [];
  // Test-only grades belong to test-brigade shifts; the server refuses them on core shifts.
  const isTestShift = report.data ? !isCoreBrigade(report.data.brigade) : false;
  const products = catalog.data?.products.filter((p) => p.active && (isTestShift || !p.testOnly)) ?? [];
  const error = catalog.error ?? report.error;

  return (
    <div>
      <PageHeader title={t('entry.title')} description={t('entry.subtitle')} />
      {ref && <ShiftSelector value={ref} onChange={setRef} canPickBrigade={canViewAll} />}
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
