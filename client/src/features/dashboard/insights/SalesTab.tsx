import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { MONTH_NAMES, formatDateShort } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import type { InsightsDto } from '@/lib/types';
import { ChartTooltip } from '../ChartTooltip';
import { Empty, InsightCard, money } from './shared';

type Operations = InsightsDto['operations'];

function Trend({ data }: { data: Operations['sales']['trend'] }) {
  const t = useT();
  const points = data.map((p) => ({ ...p, label: `${MONTH_NAMES[p.month - 1].slice(0, 3)} ${String(p.year).slice(2)}` }));
  return (
    <InsightCard title={t('ins.sales.title')} description={t('ins.sales.description')}>
      <div className="h-52 px-4" role="img" aria-label={t('ins.sales.title')}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted-foreground)" />
            <YAxis tickLine={false} axisLine={false} fontSize={12} stroke="var(--muted-foreground)" />
            <Tooltip content={<ChartTooltip unit="m³" decimals={1} />} cursor={{ fill: 'var(--muted)' }} />
            <Bar dataKey="m3" name={t('ins.sales.volume')} fill="var(--primary)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('ins.sales.month')}</TableHead>
            <TableHead className="text-right">{t('ins.sales.count')}</TableHead>
            <TableHead className="text-right">{t('ins.sales.cancelled')}</TableHead>
            <TableHead className="text-right">{t('ins.sales.volume')}</TableHead>
            <TableHead className="text-right">{t('ins.sales.amount')}</TableHead>
            <TableHead className="pr-4 text-right">{t('ins.sales.avgPrice')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...data].reverse().map((p) => (
            <TableRow key={`${p.year}-${p.month}`}>
              <TableCell className="pl-4">{`${MONTH_NAMES[p.month - 1]} ${p.year}`}</TableCell>
              <TableCell className="num text-right">{p.sales}</TableCell>
              <TableCell className="num text-right text-muted-foreground">{p.cancelled}</TableCell>
              <TableCell className="num text-right">{formatNumber(p.m3, 1)}</TableCell>
              <TableCell className="num text-right">{money(p.amount)}</TableCell>
              <TableCell className="num pr-4 text-right">{money(p.avgPrice)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InsightCard>
  );
}

function Buyers({ data }: { data: Operations['sales']['buyers'] }) {
  const t = useT();
  return (
    <InsightCard title={t('ins.buyers.title')} description={t('ins.buyers.description')}>
      {data.length === 0 ? (
        <Empty />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('ins.buyers.name')}</TableHead>
              <TableHead className="text-right">{t('ins.sales.volume')}</TableHead>
              <TableHead className="text-right">{t('ins.sales.amount')}</TableHead>
              <TableHead className="pr-4 text-right">{t('ins.buyers.share')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((b) => (
              <TableRow key={b.name}>
                <TableCell className="max-w-56 pl-4 whitespace-normal">
                  <span className="line-clamp-2 text-sm">{b.name}</span>
                </TableCell>
                <TableCell className="num text-right">{formatNumber(b.m3, 1)}</TableCell>
                <TableCell className="num text-right">{money(b.amount)}</TableCell>
                <TableCell className="num pr-4 text-right font-medium">{`${formatNumber(b.sharePct, 1)}%`}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </InsightCard>
  );
}

function Revenue({ data }: { data: Operations['sales']['products'] }) {
  const t = useT();
  return (
    <InsightCard title={t('ins.revenue.title')} description={t('ins.revenue.description')}>
      {data.length === 0 ? (
        <Empty />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('col.product')}</TableHead>
              <TableHead className="text-right">{t('col.packs')}</TableHead>
              <TableHead className="text-right">{t('ins.sales.volume')}</TableHead>
              <TableHead className="pr-4 text-right">{t('ins.sales.amount')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((p) => (
              <TableRow key={p.name}>
                <TableCell className="max-w-56 pl-4 whitespace-normal">
                  <span className="line-clamp-2 text-sm">{p.name}</span>
                </TableCell>
                <TableCell className="num text-right">{formatNumber(p.packs, 0)}</TableCell>
                <TableCell className="num text-right">{formatNumber(p.m3, 1)}</TableCell>
                <TableCell className="num pr-4 text-right">{money(p.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </InsightCard>
  );
}

function Unsold({ data }: { data: Operations['unsold'] }) {
  const t = useT();
  return (
    <InsightCard title={t('ins.unsold.title')} description={t('ins.unsold.description')}>
      {data.length === 0 ? (
        <Empty />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('col.product')}</TableHead>
              <TableHead className="text-right">{t('col.packs')}</TableHead>
              <TableHead className="text-right">{t('col.tons')}</TableHead>
              <TableHead className="text-right">{t('ins.unsold.last')}</TableHead>
              <TableHead className="pr-4 text-right">{t('ins.unsold.idle')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-56 pl-4 whitespace-normal">
                  <span className="line-clamp-2 text-sm">{r.name}</span>
                </TableCell>
                <TableCell className="num text-right">{formatNumber(r.packs, 0)}</TableCell>
                <TableCell className="num text-right">{formatNumber(r.tons, 1)}</TableCell>
                <TableCell className="num text-right text-muted-foreground">{r.lastSale ? formatDateShort(r.lastSale) : '—'}</TableCell>
                <TableCell className="num pr-4 text-right font-medium">{r.idleDays === null ? t('ins.unsold.never') : formatNumber(r.idleDays, 0)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </InsightCard>
  );
}

function Spares({ data }: { data: Operations['spares'] }) {
  const t = useT();
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <InsightCard title={t('ins.spares.title')} description={t('ins.spares.description')}>
        {data.topUsed.length === 0 ? (
          <Empty />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t('col.product')}</TableHead>
                <TableHead className="text-right">{t('ins.spares.out')}</TableHead>
                <TableHead className="pr-4 text-right">{t('ins.spares.moves')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.topUsed.map((s) => (
                <TableRow key={s.name}>
                  <TableCell className="max-w-56 pl-4 whitespace-normal">
                    <span className="line-clamp-2 text-sm">{s.name}</span>
                  </TableCell>
                  <TableCell className="num text-right">{`${formatNumber(s.out, 2)} ${s.unit}`}</TableCell>
                  <TableCell className="num pr-4 text-right text-muted-foreground">{s.moves}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </InsightCard>
      <InsightCard title={t('ins.spares.lowTitle')} description={t('ins.spares.lowDescription')}>
        {data.low.length === 0 ? (
          <Empty />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{t('col.product')}</TableHead>
                <TableHead className="text-right">{t('ins.spares.balance')}</TableHead>
                <TableHead className="text-right">{t('ins.spares.monthly')}</TableHead>
                <TableHead className="pr-4 text-right">{t('ins.spares.left')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.low.map((s) => (
                <TableRow key={s.name}>
                  <TableCell className="max-w-56 pl-4 whitespace-normal">
                    <span className="line-clamp-2 text-sm">{s.name}</span>
                  </TableCell>
                  <TableCell className="num text-right">{`${formatNumber(s.balance, 2)} ${s.unit}`}</TableCell>
                  <TableCell className="num text-right text-muted-foreground">{formatNumber(s.monthlyUse, 2)}</TableCell>
                  <TableCell className="num pr-4 text-right font-medium text-destructive">{s.monthsLeft === null ? '—' : formatNumber(s.monthsLeft, 1)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </InsightCard>
    </div>
  );
}

export function SalesTab({ data }: { data: Operations }) {
  return (
    <div className="grid gap-4">
      <Trend data={data.sales.trend} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Buyers data={data.sales.buyers} />
        <Revenue data={data.sales.products} />
      </div>
      <Unsold data={data.unsold} />
      <Spares data={data.spares} />
    </div>
  );
}
