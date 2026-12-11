import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { formatNumber } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { BrigadeNumber, InsightsDto } from '@/lib/types';
import { COVER_DANGER_DAYS, Delta, InsightCard, pctChange } from './shared';

type Production = InsightsDto['production'];

const TOP_NORMS = 8;

function Comparison({ data }: { data: Production['comparison'] }) {
  const t = useT();
  const { current: c, previous: p, lastYear: l } = data;
  const rows: { label: string; now: number | null; prev: number | null; year: number | null; decimals: number }[] = [
    { label: t('ins.cmp.tons'), now: c.tons, prev: p.tons, year: l.tons, decimals: 1 },
    { label: t('ins.cmp.m3'), now: c.m3, prev: p.m3, year: l.m3, decimals: 1 },
    { label: t('ins.cmp.packs'), now: c.packs, prev: p.packs, year: l.packs, decimals: 0 },
    { label: t('ins.cmp.soldTons'), now: c.soldTons, prev: p.soldTons, year: l.soldTons, decimals: 1 },
    { label: t('ins.cmp.soldAmount'), now: c.soldAmount, prev: p.soldAmount, year: l.soldAmount, decimals: 0 },
  ];
  const change = (now: number | null, base: number | null) => (now === null || base === null ? null : pctChange(now, base));
  return (
    <InsightCard title={t('ins.cmp.title')} description={t('ins.cmp.description')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('ins.cmp.metric')}</TableHead>
            <TableHead className="text-right">{`${c.month}.${c.year}`}</TableHead>
            <TableHead className="text-right">{t('ins.cmp.prevMonth')}</TableHead>
            <TableHead className="text-right" />
            <TableHead className="text-right">{t('ins.cmp.lastYear')}</TableHead>
            <TableHead className="pr-4 text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.label}>
              <TableCell className="pl-4">{r.label}</TableCell>
              <TableCell className="num text-right font-medium">{r.now === null ? '—' : formatNumber(r.now, r.decimals)}</TableCell>
              <TableCell className="num text-right text-muted-foreground">{r.prev === null ? '—' : formatNumber(r.prev, r.decimals)}</TableCell>
              <TableCell className="text-right">
                <Delta value={change(r.now, r.prev)} />
              </TableCell>
              <TableCell className="num text-right text-muted-foreground">{r.year === null ? '—' : formatNumber(r.year, r.decimals)}</TableCell>
              <TableCell className="pr-4 text-right">
                <Delta value={change(r.now, r.year)} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InsightCard>
  );
}

function Sorts({ data }: { data: Production['sorts'] }) {
  const t = useT();
  const total = data.reduce((acc, s) => acc + s.tons, 0);
  const prevTotal = data.reduce((acc, s) => acc + s.previousTons, 0);
  return (
    <InsightCard title={t('ins.sort.title')} description={t('ins.sort.description')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('ins.sort.section')}</TableHead>
            <TableHead className="text-right">{t('col.tons')}</TableHead>
            <TableHead className="text-right">{t('ins.sort.share')}</TableHead>
            <TableHead className="pr-4 text-right">{t('ins.sort.change')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((s) => {
            const share = total > 0 ? (s.tons / total) * 100 : null;
            const prevShare = prevTotal > 0 ? (s.previousTons / prevTotal) * 100 : null;
            const shift = share !== null && prevShare !== null ? share - prevShare : null;
            return (
              <TableRow key={s.section}>
                <TableCell className="pl-4">{PRODUCT_SECTION_LABELS[s.section]}</TableCell>
                <TableCell className="num text-right">{formatNumber(s.tons, 1)}</TableCell>
                <TableCell className="num text-right font-medium">{share === null ? '—' : `${formatNumber(share, 1)}%`}</TableCell>
                <TableCell className="num pr-4 text-right text-muted-foreground">
                  {shift === null ? '—' : `${shift > 0 ? '+' : ''}${formatNumber(shift, 1)} pp`}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </InsightCard>
  );
}

function Ranking({ data }: { data: Production['brigades'] }) {
  const t = useT();
  const rows = [...data].sort((a, b) => b.tons - a.tons);
  const perShift = (tons: number, shifts: number) => (shifts > 0 ? formatNumber(tons / shifts, 1) : '—');
  return (
    <InsightCard title={t('ins.rank.title')} description={t('ins.rank.description')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('ins.rank.brigade')}</TableHead>
            <TableHead className="text-right">{t('ins.rank.tons')}</TableHead>
            <TableHead className="text-right">{t('ins.rank.shifts')}</TableHead>
            <TableHead className="text-right">{t('ins.rank.perShift')}</TableHead>
            <TableHead className="text-right">{t('ins.rank.day')}</TableHead>
            <TableHead className="text-right">{t('ins.rank.night')}</TableHead>
            <TableHead className="text-right">{t('ins.rank.over')}</TableHead>
            <TableHead className="pr-4 text-right">{t('ins.rank.avg')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((b) => (
            <TableRow key={b.number}>
              <TableCell className="pl-4">
                <BrigadeChip brigade={b.number as BrigadeNumber} />
              </TableCell>
              <TableCell className="num text-right font-medium">{formatNumber(b.tons, 1)}</TableCell>
              <TableCell className="num text-right">{b.shifts}</TableCell>
              <TableCell className="num text-right">{b.tonsPerShift === null ? '—' : formatNumber(b.tonsPerShift, 2)}</TableCell>
              <TableCell className="num text-right">{perShift(b.dayTons, b.dayShifts)}</TableCell>
              <TableCell className="num text-right">{perShift(b.nightTons, b.nightShifts)}</TableCell>
              <TableCell className="text-right">{b.overNorm > 0 ? <Badge variant="destructive">{b.overNorm}</Badge> : <span className="num">0</span>}</TableCell>
              <TableCell className="pr-4 text-right">
                <Delta value={b.avgDeltaPct} higherIsBad />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InsightCard>
  );
}

function Norms({ data }: { data: Production['norms'] }) {
  const t = useT();
  const rows = data
    .filter((n) => n.deltaPct !== null)
    .sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0))
    .slice(0, TOP_NORMS);
  const brigadeDelta = (value: number | null, norm: number) => (value === null || norm <= 0 ? null : ((value - norm) / norm) * 100);
  return (
    <InsightCard title={t('ins.norm.title')} description={t('ins.norm.description')}>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{t('ins.norm.empty')}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('ins.norm.material')}</TableHead>
              <TableHead className="text-right">{t('norms.norm')}</TableHead>
              <TableHead className="text-right">{t('norms.actual')}</TableHead>
              <TableHead className="text-right">{t('ins.norm.diff')}</TableHead>
              <TableHead className="text-right">{t('ins.norm.excess')}</TableHead>
              {[1, 2, 3, 4].map((n) => (
                <TableHead key={n} className="text-right">
                  <BrigadeChip brigade={n as BrigadeNumber} variant="code" />
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((n) => (
              <TableRow key={n.id}>
                <TableCell className="max-w-56 pl-4 whitespace-normal">
                  <span className="line-clamp-2 text-sm">{n.name}</span>
                </TableCell>
                <TableCell className="num text-right">{formatNumber(n.norm, 3)}</TableCell>
                <TableCell className="num text-right font-medium">{formatNumber(n.actual, 3)}</TableCell>
                <TableCell className="text-right">
                  <Delta value={n.deltaPct} higherIsBad />
                </TableCell>
                <TableCell className="num text-right">{n.excess === null ? '—' : `${n.excess > 0 ? '+' : ''}${formatNumber(n.excess, 1)} ${n.unit}`}</TableCell>
                {n.byBrigade.map((value, i) => (
                  <TableCell key={i} className="text-right">
                    <Delta value={brigadeDelta(value, n.norm)} higherIsBad />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </InsightCard>
  );
}

function CoverBadge({ days }: { days: number | null }) {
  const t = useT();
  if (days === null) return <span className="text-muted-foreground">—</span>;
  const tone =
    days < COVER_DANGER_DAYS ? 'bg-destructive/12 text-destructive' : days < COVER_DANGER_DAYS * 2 ? 'bg-warning/15 text-warning-ink' : 'bg-success/12 text-success-ink';
  return <span className={`num inline-block rounded-md px-1.5 py-0.5 text-xs font-medium ${tone}`}>{`${formatNumber(days, 0)} ${t('ins.unit.days')}`}</span>;
}

function Cover({ data }: { data: Production['rawCover'] }) {
  const t = useT();
  const rows = [...data].sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));
  return (
    <InsightCard title={t('ins.cover.title')} description={t('ins.cover.description')}>
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">{t('ins.cover.empty')}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('ins.cover.material')}</TableHead>
              <TableHead className="text-right">{t('ins.cover.opening')}</TableHead>
              <TableHead className="text-right">{t('ins.cover.incoming')}</TableHead>
              <TableHead className="text-right">{t('ins.cover.used')}</TableHead>
              <TableHead className="text-right">{t('ins.cover.closing')}</TableHead>
              <TableHead className="text-right">{t('ins.cover.daily')}</TableHead>
              <TableHead className="pr-4 text-right">{t('ins.cover.left')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-56 pl-4 whitespace-normal">
                  <span className="line-clamp-2 text-sm">{r.name}</span>
                  <span className="text-xs text-muted-foreground">{r.unit}</span>
                </TableCell>
                <TableCell className="num text-right">{formatNumber(r.opening, 1)}</TableCell>
                <TableCell className="num text-right">{formatNumber(r.incoming, 1)}</TableCell>
                <TableCell className="num text-right">{formatNumber(r.used, 1)}</TableCell>
                <TableCell className="num text-right font-medium">{formatNumber(r.closing, 1)}</TableCell>
                <TableCell className="num text-right">{r.avgDaily === null ? '—' : formatNumber(r.avgDaily, 1)}</TableCell>
                <TableCell className="pr-4 text-right">
                  <CoverBadge days={r.daysLeft} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </InsightCard>
  );
}

export function ProductionTab({ data }: { data: Production }) {
  return (
    <div className="grid gap-4">
      <Comparison data={data.comparison} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Sorts data={data.sorts} />
        <Ranking data={data.brigades} />
      </div>
      <Norms data={data.norms} />
      <Cover data={data.rawCover} />
    </div>
  );
}
