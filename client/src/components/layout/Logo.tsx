import { useT } from '@/i18n/store';
import { cn } from '@/lib/utils';

type Props = {
  className?: string;
  showText?: boolean;
};

export function Logo({ className, showText = true }: Props) {
  const t = useT();
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <img src="/logo-mark.png" alt="" aria-hidden className="size-9 shrink-0 rounded-lg bg-white object-contain" />
      {showText && (
        <div className="leading-tight">
          <div className="font-heading text-[15px] font-semibold tracking-tight">Basaltium</div>
          <div className="text-[11px] text-sidebar-foreground/60">{t('app.tagline')}</div>
        </div>
      )}
    </div>
  );
}
