import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatNumber, percentDelta } from '@/lib/format';
import type { DashboardDto } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Over the norm by more than this percentage is a red flag; between 0 and this is amber. */
const DANGER_THRESHOLD_PCT = 5;

function deviationClass(delta: number | null): string {
  if (delta === null) return 'text-muted-foreground';
  if (delta > DANGER_THRESHOLD_PCT) return 'bg-destructive/12 text-destructive';
  if (delta > 0) return 'bg-warning/15 text-warning-ink';
  return 'bg-success/12 text-success-ink';
}

export function NormsTable({ norms }: { norms: DashboardDto['norms'] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Xom ashyo sarfi: me'yor va haqiqiy</CardTitle>
        <CardDescription>1 tonna mahsulotga sarf. Me'yordan oshgani qizil/sariq bilan belgilanadi.</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Xom ashyo</TableHead>
              <TableHead className="text-right">Me'yor</TableHead>
              <TableHead className="text-right">Haqiqiy</TableHead>
              <TableHead className="pr-4 text-right">Farq</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {norms.map((row) => {
              const delta = percentDelta(row.actual, row.norm);
              return (
                <TableRow key={row.id}>
                  <TableCell className="max-w-[16rem] pl-4 whitespace-normal">
                    <div className="line-clamp-2 text-sm" title={row.name}>
                      {row.name}
                    </div>
                    <div className="text-xs text-muted-foreground">{row.unit}/tn</div>
                  </TableCell>
                  <TableCell className="num text-right">{formatNumber(row.norm, 3)}</TableCell>
                  <TableCell className="num text-right font-medium">{formatNumber(row.actual, 3)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <span className={cn('num inline-block rounded-md px-1.5 py-0.5 text-xs font-medium', deviationClass(delta))}>
                      {delta === null ? '—' : `${delta > 0 ? '+' : ''}${formatNumber(delta, 1)}%`}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
