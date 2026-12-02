import { Eye } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import type { ExtraBrigadesReport as ExtraReport } from '@/lib/types';

type Props = {
  extras: ExtraReport;
  /** Core-only production, the figure the Excel export carries. */
  coreTons: number;
};

const cell = 'px-3 py-2 text-right num whitespace-nowrap';
const head = 'px-3 py-2 text-right font-medium whitespace-nowrap';

/**
 * Added brigades the superadmin shows in reports. Kept apart from the core grids on purpose: these
 * figures never reach the core totals, warehouse stock or the Excel export.
 */
export function ExtraBrigadesReport({ extras, coreTons }: Props) {
  if (extras.brigades.length === 0) return null;
  const hasRows = extras.products.length > 0 || extras.raws.length > 0;

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Eye className="size-4 text-primary" aria-hidden /> Qo'shimcha brigadalar
        </CardTitle>
        <CardDescription>
          {extras.brigades.map((b) => b.name).join(', ')} — faqat saytda ko'rinadi. Excel hisobotiga, ombor qoldig'iga va asosiy jamiga
          kirmaydi.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm">
          Asosiy jami: <span className="num font-semibold">{formatTons(coreTons)} tn</span> · Qo'shimcha brigadalar bilan jami:{' '}
          <span className="num font-semibold">{formatTons(coreTons + extras.productTotals.tons)} tn</span>
        </p>
        {!hasRows && <p className="text-sm text-muted-foreground">Bu oyda qo'shimcha brigadalar ma'lumot kiritmagan.</p>}
        {extras.products.length > 0 && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">Qo'shimcha brigadalar: tayyor mahsulot</caption>
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Tayyor mahsulot</th>
                  {extras.brigades.map((b) => (
                    <th key={b.number} className={head}>
                      {b.name}
                    </th>
                  ))}
                  <th className={head}>Pachka</th>
                  <th className={head}>m²</th>
                  <th className={head}>m³</th>
                  <th className={head}>tn</th>
                </tr>
              </thead>
              <tbody>
                {extras.products.map((r) => (
                  <tr key={r.item.id} className="border-t">
                    <td className="px-3 py-2">{r.item.name}</td>
                    {r.byBrigade.map((v, j) => (
                      <td key={extras.brigades[j].number} className={cell}>
                        {formatPacks(v)}
                      </td>
                    ))}
                    <td className={cell}>{formatPacks(r.produced)}</td>
                    <td className={cell}>{formatNumber(r.m2, 2)}</td>
                    <td className={cell}>{formatNumber(r.m3, 3)}</td>
                    <td className={cell}>{formatTons(r.tons)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t bg-muted/30 font-semibold">
                <tr>
                  <td className="px-3 py-2">Jami</td>
                  {extras.productTotals.byBrigade.map((v, j) => (
                    <td key={extras.brigades[j].number} className={cell}>
                      {formatPacks(v)}
                    </td>
                  ))}
                  <td className={cell}>{formatPacks(extras.productTotals.produced)}</td>
                  <td className={cell}>{formatNumber(extras.productTotals.m2, 2)}</td>
                  <td className={cell}>{formatNumber(extras.productTotals.m3, 3)}</td>
                  <td className={cell}>{formatTons(extras.productTotals.tons)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {extras.raws.length > 0 && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <caption className="sr-only">Qo'shimcha brigadalar: xom ashyo sarfi</caption>
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Xom ashyo sarfi</th>
                  {extras.brigades.map((b) => (
                    <th key={b.number} className={head}>
                      {b.name}
                    </th>
                  ))}
                  <th className={head}>Jami</th>
                </tr>
              </thead>
              <tbody>
                {extras.raws.map((r) => (
                  <tr key={r.item.id} className="border-t">
                    <td className="px-3 py-2">
                      {r.item.name} <span className="text-xs text-muted-foreground">{r.item.unit}</span>
                    </td>
                    {r.byBrigade.map((v, j) => (
                      <td key={extras.brigades[j].number} className={cell}>
                        {formatNumber(v, 3)}
                      </td>
                    ))}
                    <td className={cell}>{formatNumber(r.total, 3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
