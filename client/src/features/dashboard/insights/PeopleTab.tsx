import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { formatDateShort } from '@/lib/dates';
import { formatNumber } from '@/lib/format';
import type { BrigadeNumber, InsightsDto } from '@/lib/types';
import { InsightCard } from './shared';

type Operations = InsightsDto['operations'];

const pct = (value: number | null): string => (value === null ? '—' : `${formatNumber(value, 1)}%`);

function Attendance({ data }: { data: Operations['attendance'] }) {
  const t = useT();
  return (
    <InsightCard title={t('ins.att.title')} description={t('ins.att.description')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('ins.rank.brigade')}</TableHead>
            <TableHead className="text-right">{t('ins.att.worked')}</TableHead>
            <TableHead className="text-right">{t('ins.att.absent')}</TableHead>
            <TableHead className="text-right">{t('ins.att.leave')}</TableHead>
            <TableHead className="text-right">{t('ins.att.hours')}</TableHead>
            <TableHead className="pr-4 text-right">{t('ins.att.overtime')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((b) => (
            <TableRow key={b.number}>
              <TableCell className="pl-4">
                <BrigadeChip brigade={b.number as BrigadeNumber} />
              </TableCell>
              <TableCell className="num text-right">{b.worked}</TableCell>
              <TableCell className="num text-right">
                {b.absent} <span className="text-xs text-muted-foreground">{pct(b.absentPct)}</span>
              </TableCell>
              <TableCell className="num text-right">
                {b.leave} <span className="text-xs text-muted-foreground">{pct(b.leavePct)}</span>
              </TableCell>
              <TableCell className="num text-right">{formatNumber(b.hours, 0)}</TableCell>
              <TableCell className="num pr-4 text-right font-medium">{formatNumber(b.overtimeHours, 0)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InsightCard>
  );
}

function Discipline({ data }: { data: Operations['discipline'] }) {
  const t = useT();
  return (
    <InsightCard title={t('ins.disc.title')} description={t('ins.disc.description')}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{t('ins.rank.brigade')}</TableHead>
            <TableHead className="text-right">{t('ins.disc.reports')}</TableHead>
            <TableHead className="text-right">{t('ins.disc.late')}</TableHead>
            <TableHead className="text-right">{t('ins.disc.avgLate')}</TableHead>
            <TableHead className="pr-4 text-right">{t('ins.disc.missing')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.brigades.map((b) => (
            <TableRow key={b.number}>
              <TableCell className="pl-4">
                <BrigadeChip brigade={b.number as BrigadeNumber} />
              </TableCell>
              <TableCell className="num text-right">{b.reports}</TableCell>
              <TableCell className="num text-right">{b.late}</TableCell>
              <TableCell className="num text-right text-muted-foreground">
                {b.avgLateHours === null ? '—' : `${formatNumber(b.avgLateHours, 1)} ${t('ins.unit.hours')}`}
              </TableCell>
              <TableCell className={b.missing > 0 ? 'num pr-4 text-right font-medium text-destructive' : 'num pr-4 text-right'}>{b.missing}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">{t('ins.disc.missingTitle')}</p>
      {data.missing.length === 0 ? (
        <p className="px-4 pb-3 text-sm text-muted-foreground">{t('ins.disc.missingEmpty')}</p>
      ) : (
        <ul className="grid gap-1 px-4 pb-3 text-sm">
          {data.missing.map((m) => (
            <li key={`${m.date}|${m.shift}|${m.brigade}`} className="flex items-center gap-2">
              <span className="num text-muted-foreground">{formatDateShort(m.date)}</span>
              <span>{m.shift === 'day' ? t('shift.day') : t('shift.night')}</span>
              <BrigadeChip brigade={m.brigade as BrigadeNumber} />
            </li>
          ))}
        </ul>
      )}
    </InsightCard>
  );
}

export function PeopleTab({ data }: { data: Operations }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Attendance data={data.attendance} />
      <Discipline data={data.discipline} />
    </div>
  );
}
