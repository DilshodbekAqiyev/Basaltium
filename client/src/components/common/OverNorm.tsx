import { TriangleAlert } from 'lucide-react';
import { useT } from '@/i18n/store';
import { cn } from '@/lib/utils';

type Props = {
  /** Percent above the norm (positive). */
  delta: number;
  className?: string;
};

/** Warning icon + "+N%" shown next to a per-ton value that exceeds its norm, so the state is not colour-only. */
export function OverNorm({ delta, className }: Props) {
  const t = useT();
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-destructive', className)}>
      <TriangleAlert className="size-3 shrink-0" role="img" aria-label={t('overNorm.label')} aria-hidden={false} />
      <span>+{Math.round(delta)}%</span>
    </span>
  );
}
