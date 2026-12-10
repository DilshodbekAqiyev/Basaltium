import { Skeleton } from '@/components/ui/skeleton';
import { useT } from '@/i18n/store';

function SectionSkeleton({ rows }: { rows: number }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b px-4 py-4">
        <Skeleton className="h-5 w-48" />
      </div>
      <ul className="divide-y">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="grid gap-2 px-3 py-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4 sm:px-4">
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="h-11 w-full sm:w-40" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Mirrors the shift form layout (two lists of label + input rows) while it loads. */
export function ShiftFormSkeleton() {
  const t = useT();
  return (
    <div className="grid gap-4 xl:grid-cols-2 xl:items-start" aria-busy="true" aria-label={t('common.loading')}>
      <SectionSkeleton rows={6} />
      <SectionSkeleton rows={8} />
    </div>
  );
}
