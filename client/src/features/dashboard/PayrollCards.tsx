import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { formatNumber } from '@/lib/format';
import type { DashboardDto } from '@/lib/types';

type Payroll = NonNullable<DashboardDto['payroll']>;

const money = (value: number): string => formatNumber(value, 0);
/** Wages as a share of the monthly fund; null while the fund is still zero (no hourly rates yet). */
const share = (total: number, fund: number): string | null => (fund > 0 ? `${formatNumber((total / fund) * 100, 1)}%` : null);

function Figure({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`num font-heading text-xl tracking-tight ${strong ? 'font-bold' : 'font-semibold'}`}>{money(value)}</span>
    </div>
  );
}

/** The monthly fund and the wages of the month: the two statistics only the superadmin and the two directors see. */
export function PayrollCards({ payroll }: { payroll: Payroll }) {
  const t = useT();
  const used = share(payroll.total, payroll.fund);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('pay.title')}</CardTitle>
        <CardDescription>{t('pay.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 px-0">
        <div className="grid grid-cols-2 gap-3 px-4 lg:grid-cols-4">
          <Figure label={t('att.pay.fund')} value={payroll.fund} />
          <Figure label={t('att.pay.sumTotal')} value={payroll.total} strong />
          <Figure label={t('att.pay.sumExtra')} value={payroll.extra} />
          <Figure label={t('att.pay.sumFromFund')} value={payroll.fromFund} />
        </div>
        {payroll.fund === 0 ? (
          <p className="px-4 text-sm text-muted-foreground">{t('pay.empty')}</p>
        ) : (
          <div>
            <p className="px-4 pb-1 text-xs font-medium text-muted-foreground">
              {t('pay.byBrigade')} · {t('pay.usedOfFund')}: <span className="num">{used}</span>
            </p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">{t('entry.brigade')}</TableHead>
                  <TableHead className="text-right">{t('att.pay.fund')}</TableHead>
                  <TableHead className="text-right">{t('att.pay.sumTotal')}</TableHead>
                  <TableHead className="text-right">{t('att.pay.sumExtra')}</TableHead>
                  <TableHead className="pr-4 text-right">%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payroll.brigades.map((b) => (
                  <TableRow key={b.number}>
                    <TableCell className="pl-4">{b.name}</TableCell>
                    <TableCell className="num text-right">{money(b.fund)}</TableCell>
                    <TableCell className="num text-right font-medium">{money(b.total)}</TableCell>
                    <TableCell className="num text-right">{money(b.extra)}</TableCell>
                    <TableCell className="num pr-4 text-right">{share(b.total, b.fund) ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
