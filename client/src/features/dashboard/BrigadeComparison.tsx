import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useT } from '@/i18n/store';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { BRIGADE_CHART_COLORS } from '@/lib/labels';
import { isCoreBrigade, type DashboardDto } from '@/lib/types';
import { ChartTooltip } from './ChartTooltip';

type Props = {
  brigades: DashboardDto['brigades'];
  /** Added brigades shown in reports: listed after the core ones, outside every total. */
  extraBrigades: DashboardDto['extraBrigades'];
};

/** Added brigades have no series colour of their own. */
const EXTRA_BRIGADE_COLOR = 'var(--muted-foreground)';
const colorOf = (n: number): string => (isCoreBrigade(n) ? BRIGADE_CHART_COLORS[n] : EXTRA_BRIGADE_COLOR);

export function BrigadeComparison({ brigades: core, extraBrigades }: Props) {
  const t = useT();
  const brigades = [...core.filter((b) => b.shown), ...extraBrigades];
  const data = brigades.map((b) => ({ ...b, label: b.name || t('brigades.fallbackName', { number: b.number }) }));
  const maxTons = Math.max(...brigades.map((b) => b.tons), 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('brigades.title')}</CardTitle>
        <CardDescription>{t('brigades.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="h-56" role="img" aria-label={t('brigades.chart')}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted-foreground)" />
              <YAxis
                tickLine={false}
                axisLine={false}
                fontSize={12}
                stroke="var(--muted-foreground)"
                tickFormatter={(v: number) => formatNumber(v, 0)}
              />
              <Tooltip cursor={{ fill: 'var(--muted)' }} content={<ChartTooltip unit={t('unit.tn')} decimals={3} />} />
              <Bar dataKey="tons" name={t('unit.tn')} radius={[6, 6, 0, 0]} maxBarSize={56}>
                {data.map((b) => (
                  <Cell key={b.number} fill={colorOf(b.number)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {brigades.map((b) => (
            <li key={b.number} className="rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <BrigadeChip brigade={b.number} />
                <span className="text-xs text-muted-foreground">{t('brigades.shifts', { count: b.shifts })}</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
                <span className="num font-semibold">
                  {formatTons(b.tons)} {t('unit.tn')}
                </span>
                <span className="num text-muted-foreground">
                  {formatPacks(b.packs)} {t('unit.pack')}
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                <span className="num font-medium text-foreground">
                  {b.kgPerHour !== null ? t('brigades.kgPerHour', { value: formatNumber(b.kgPerHour, 1) }) : t('brigades.kgPerHourNone')}
                </span>
                <span className="num">{t('brigades.workedHours', { value: formatNumber(b.workedHours, 0) })}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${maxTons > 0 ? (b.tons / maxTons) * 100 : 0}%`,
                    background: colorOf(b.number),
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
