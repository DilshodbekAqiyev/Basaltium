import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useT } from '@/i18n/store';
import { formatDateLong } from '@/lib/dates';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import type { DashboardDto } from '@/lib/types';

type Sales = NonNullable<DashboardDto['sales']>;
type Stock = NonNullable<DashboardDto['stock']>;
type Share = Sales['byProduct'][number];

function Figure({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span>
        <span className="num font-heading text-xl font-semibold tracking-tight">{value}</span> <span className="text-xs text-muted-foreground">{unit}</span>
      </span>
    </div>
  );
}

function ShareTable({ title, nameHead, rows }: { title: string; nameHead: string; rows: Share[] }) {
  const t = useT();
  if (rows.length === 0) return null;
  return (
    <div>
      <p className="px-4 pb-1 text-xs font-medium text-muted-foreground">{title}</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{nameHead}</TableHead>
            <TableHead className="text-right">{t('col.packs')}</TableHead>
            <TableHead className="text-right">{t('unit.m3')}</TableHead>
            <TableHead className="pr-4 text-right">{t('col.tons')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.name}>
              <TableCell className="max-w-56 pl-4 whitespace-normal">
                <span className="line-clamp-2 text-sm">{row.name}</span>
              </TableCell>
              <TableCell className="num text-right">{formatPacks(row.packs)}</TableCell>
              <TableCell className="num text-right">{formatNumber(row.m3, 2)}</TableCell>
              <TableCell className="num pr-4 text-right">{formatTons(row.tons)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Warehouse side of the dashboard: finished goods in stock and the month's nakladnoy sales. */
export function WarehouseCards({ sales, stock }: { sales: Sales; stock: Stock }) {
  const t = useT();
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t('warehouse.stock.title')}</CardTitle>
          <CardDescription>{t('warehouse.stock.asOf', { date: formatDateLong(stock.date) })}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 px-0">
          <div className="grid grid-cols-3 gap-3 px-4">
            <Figure label={t('col.packs')} value={formatPacks(stock.totals.packs)} unit={t('unit.pack')} />
            <Figure label={t('col.volume')} value={formatNumber(stock.totals.m3, 2)} unit={t('unit.m3')} />
            <Figure label={t('col.weight')} value={formatTons(stock.totals.tons)} unit={t('unit.tn')} />
          </div>
          {stock.rows.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">{t('warehouse.stock.empty')}</p>
          ) : (
            <ShareTable title={t('warehouse.stock.byProduct')} nameHead={t('col.product')} rows={stock.rows} />
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t('warehouse.sales.title')}</CardTitle>
          <CardDescription>{t('warehouse.sales.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 px-0">
          <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-4">
            <Figure label={t('warehouse.sales.invoices')} value={formatNumber(sales.sales, 0)} unit={t('unit.pcs')} />
            <Figure label={t('col.packs')} value={formatPacks(sales.packs)} unit={t('unit.pack')} />
            <Figure label={t('col.volume')} value={formatNumber(sales.m3, 2)} unit={t('unit.m3')} />
            <Figure label={t('col.weight')} value={formatTons(sales.tons)} unit={t('unit.tn')} />
          </div>
          {sales.amount !== null && (
            <p className="px-4 text-sm text-muted-foreground">
              {t('warehouse.sales.amount')} <span className="num font-medium text-foreground">{formatNumber(sales.amount, 0)}</span>
            </p>
          )}
          {sales.sales === 0 && <p className="px-4 text-sm text-muted-foreground">{t('warehouse.sales.none')}</p>}
          <ShareTable title={t('warehouse.sales.byProduct')} nameHead={t('col.product')} rows={sales.byProduct} />
          <ShareTable title={t('warehouse.sales.byCustomer')} nameHead={t('col.customer')} rows={sales.byCustomer} />
        </CardContent>
      </Card>
    </div>
  );
}
