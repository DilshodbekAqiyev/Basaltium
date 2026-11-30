import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { BRIGADE_CHART_COLORS } from '@/lib/labels';
import type { DashboardDto } from '@/lib/types';
import { ChartTooltip } from './ChartTooltip';

export function BrigadeComparison({ brigades }: { brigades: DashboardDto['brigades'] }) {
  const data = brigades.map((b) => ({ ...b, label: b.name || `${b.number}-brigada` }));
  const maxTons = Math.max(...brigades.map((b) => b.tons), 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Brigadalar taqqoslamasi</CardTitle>
        <CardDescription>Oy davomida ishlab chiqarilgan tonna</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="h-56" role="img" aria-label="Brigadalar bo'yicha tonna diagrammasi">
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
              <Tooltip cursor={{ fill: 'var(--muted)' }} content={<ChartTooltip unit="tn" decimals={3} />} />
              <Bar dataKey="tons" name="Tonna" radius={[6, 6, 0, 0]} maxBarSize={56}>
                {data.map((b) => (
                  <Cell key={b.number} fill={BRIGADE_CHART_COLORS[b.number]} />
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
                <span className="text-xs text-muted-foreground">{b.shifts} smena</span>
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2 text-sm">
                <span className="num font-semibold">{formatTons(b.tons)} tn</span>
                <span className="num text-muted-foreground">{formatPacks(b.packs)} pachka</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${maxTons > 0 ? (b.tons / maxTons) * 100 : 0}%`,
                    background: BRIGADE_CHART_COLORS[b.number],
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
