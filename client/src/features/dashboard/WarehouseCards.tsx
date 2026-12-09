import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
  if (rows.length === 0) return null;
  return (
    <div>
      <p className="px-4 pb-1 text-xs font-medium text-muted-foreground">{title}</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">{nameHead}</TableHead>
            <TableHead className="text-right">Pachka</TableHead>
            <TableHead className="text-right">m³</TableHead>
            <TableHead className="pr-4 text-right">Tonna</TableHead>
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
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Ombordagi tayyor mahsulot</CardTitle>
          <CardDescription>{formatDateLong(stock.date)} kun oxiridagi qoldiq</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 px-0">
          <div className="grid grid-cols-3 gap-3 px-4">
            <Figure label="Pachka" value={formatPacks(stock.totals.packs)} unit="pachka" />
            <Figure label="Hajm" value={formatNumber(stock.totals.m3, 2)} unit="m³" />
            <Figure label="Og'irlik" value={formatTons(stock.totals.tons)} unit="tn" />
          </div>
          {stock.rows.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">Omborda tayyor mahsulot yo'q.</p>
          ) : (
            <ShareTable title="Mahsulot bo'yicha" nameHead="Mahsulot" rows={stock.rows} />
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Omborxona sotuvi</CardTitle>
          <CardDescription>Oy davomidagi nakladnoylar (bekor qilinganlari hisobga olinmaydi)</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 px-0">
          <div className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-4">
            <Figure label="Nakladnoy" value={formatNumber(sales.sales, 0)} unit="ta" />
            <Figure label="Pachka" value={formatPacks(sales.packs)} unit="pachka" />
            <Figure label="Hajm" value={formatNumber(sales.m3, 2)} unit="m³" />
            <Figure label="Og'irlik" value={formatTons(sales.tons)} unit="tn" />
          </div>
          {sales.amount !== null && (
            <p className="px-4 text-sm text-muted-foreground">
              Summa: <span className="num font-medium text-foreground">{formatNumber(sales.amount, 0)}</span>
            </p>
          )}
          {sales.sales === 0 && <p className="px-4 text-sm text-muted-foreground">Bu oyda sotuv yo'q.</p>}
          <ShareTable title="Nima qancha sotilgan" nameHead="Mahsulot" rows={sales.byProduct} />
          <ShareTable title="Eng ko'p olganlar" nameHead="Xaridor" rows={sales.byCustomer} />
        </CardContent>
      </Card>
    </div>
  );
}
