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
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" className="fill-sidebar-accent" />
        <path d="M9 23 16 8l7 15z" fill="none" className="stroke-sidebar-primary" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M12.2 17.5h7.6" className="stroke-sidebar-primary" strokeWidth="2.2" />
      </svg>
      {showText && (
        <div className="leading-tight">
          <div className="font-heading text-[15px] font-semibold tracking-tight">Basaltium</div>
          <div className="text-[11px] text-sidebar-foreground/60">{t('app.tagline')}</div>
        </div>
      )}
    </div>
  );
}
