import { useBrigades } from '@/hooks/useReference';
import { addedBrigadeNote, brigadeStyle } from '@/lib/labels';
import type { BrigadeNumber } from '@/lib/types';
import { cn } from '@/lib/utils';

type Props = {
  brigade: BrigadeNumber | null;
  variant?: 'full' | 'code';
  className?: string;
};

export function BrigadeChip({ brigade, variant = 'full', className }: Props) {
  const { byNumber } = useBrigades();
  if (brigade === null) {
    return (
      <span className={cn('inline-flex items-center rounded-md border border-dashed px-1.5 text-xs text-muted-foreground', className)}>
        —
      </span>
    );
  }
  const info = byNumber(brigade);
  const style = brigadeStyle(brigade);
  return (
    <span
      title={info.test ? `${info.name} · ${addedBrigadeNote(info.shown)}` : info.name}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        style.chip,
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', style.dot)} aria-hidden />
      {variant === 'code' ? info.code : info.name}
      {info.test && <span className="text-[0.65rem] font-semibold uppercase">test</span>}
    </span>
  );
}
