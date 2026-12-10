import { Moon, Sun } from 'lucide-react';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentShift } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { SHIFT_SHORT } from '@/lib/labels';

export function CurrentShiftIndicator() {
  const t = useT();
  const { data, isLoading } = useCurrentShift();
  if (isLoading) return <Skeleton className="h-8 w-40" />;
  if (!data) return null;
  const Icon = data.shift === 'day' ? Sun : Moon;
  return (
    <div
      className="hidden items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-xs md:flex"
      title={t('layout.currentShift')}
    >
      <span className="relative flex size-2" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-success" />
      </span>
      <Icon className="size-3.5 text-muted-foreground" aria-hidden />
      <span className="font-medium">{t('layout.shiftLabel', { shift: SHIFT_SHORT[data.shift] })}</span>
      <BrigadeChip brigade={data.brigade} />
    </div>
  );
}
