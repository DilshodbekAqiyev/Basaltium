import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyState } from '@/components/common/States';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useBrigades } from '@/hooks/useReference';
import { formatDateLong, parseYmd } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import { BRIGADE_CHART_COLORS } from '@/lib/labels';
import { BRIGADE_NUMBERS, type DashboardDto } from '@/lib/types';
import { ChartTooltip } from './ChartTooltip';

export function DailyProduction({ daily }: { daily: DashboardDto['daily'] }) {
  const { byNumber } = useBrigades();
  const data = daily.map((d) => {
    const row: Record<string, number | string> = { date: d.date, day: parseYmd(d.date).day };
    BRIGADE_NUMBERS.forEach((n, i) => {
      if (byNumber(n).inDashboard) row[`b${n}`] = d.byBrigade[i] ?? 0;
    });
    return row;
  });
  const hasData = daily.some((d) => d.tons > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Kunlik ishlab chiqarish</CardTitle>
        <CardDescription>Har kuni brigadalar bo'yicha tonna</CardDescription>
      </CardHeader>
      <CardContent>
        {hasData ? (
          <div className="h-72" role="img" aria-label="Kunlik ishlab chiqarish diagrammasi">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={11} stroke="var(--muted-foreground)" interval="preserveStartEnd" />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  stroke="var(--muted-foreground)"
                  tickFormatter={(v: number) => formatNumber(v, 0)}
                />
                <Tooltip
                  cursor={{ fill: 'var(--muted)' }}
                  content={
                    <ChartTooltip
                      unit="tn"
                      decimals={3}
                      labelFormatter={(day) => {
                        const found = data.find((row) => row.day === day);
                        return found ? formatDateLong(String(found.date)) : String(day);
                      }}
                    />
                  }
                />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                {BRIGADE_NUMBERS.filter((n) => byNumber(n).inDashboard).map((n) => (
                  <Bar key={n} dataKey={`b${n}`} name={byNumber(n).name} stackId="t" fill={BRIGADE_CHART_COLORS[n]} maxBarSize={22} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState title="Bu oyda hali ishlab chiqarish yo'q" description="Smena hisobotlari kiritilgach, diagramma shu yerda paydo bo'ladi." />
        )}
      </CardContent>
    </Card>
  );
}
