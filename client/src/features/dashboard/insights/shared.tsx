import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useT } from '@/i18n/store';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

/** A change beyond this percentage is strongly coloured; a smaller one is amber. */
export const DANGER_PCT = 5;
/** Raw material left for fewer days than this is shown in red, fewer than twice this in amber. */
export const COVER_DANGER_DAYS = 7;

export function InsightCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="overflow-x-auto px-0">{children}</CardContent>
    </Card>
  );
}

export function Empty() {
  const t = useT();
  return <p className="px-4 py-3 text-sm text-muted-foreground">{t('ins.none')}</p>;
}

export function pctChange(value: number, base: number): number | null {
  return base === 0 ? null : ((value - base) / base) * 100;
}

/** A signed percentage; `higherIsBad` flips the colours (a norm overrun is bad, a sales growth is good). */
export function Delta({ value, higherIsBad = false }: { value: number | null; higherIsBad?: boolean }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const bad = higherIsBad ? value > 0 : value < 0;
  const strong = Math.abs(value) > DANGER_PCT;
  const tone =
    Math.abs(value) < 0.05
      ? 'text-muted-foreground'
      : bad
        ? strong
          ? 'bg-destructive/12 text-destructive'
          : 'bg-warning/15 text-warning-ink'
        : 'bg-success/12 text-success-ink';
  return <span className={cn('num inline-block rounded-md px-1.5 py-0.5 text-xs font-medium', tone)}>{`${value > 0 ? '+' : ''}${formatNumber(value, 1)}%`}</span>;
}

export const money = (value: number | null): string => (value === null ? '—' : formatNumber(value, 0));
