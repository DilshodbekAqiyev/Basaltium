import { Lock } from 'lucide-react';
import { useState } from 'react';
import { DatePicker } from '@/components/common/DatePicker';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton, TableSkeleton } from '@/components/common/States';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePeriod } from '@/features/monthly-report/api';
import { useCatalog, useSettings } from '@/hooks/useReference';
import { currentYearMonth, toYmd, type YearMonth } from '@/lib/dates';
import { useWarehouseDay } from './api';
import { DailyWarehouseForm } from './DailyWarehouseForm';
import { OpeningsPanel } from './OpeningsPanel';

function DailyTab() {
  const [date, setDate] = useState(() => toYmd(new Date()));
  const catalog = useCatalog();
  const settings = useSettings();
  const day = useWarehouseDay(date);
  const raws = catalog.data?.raws.filter((r) => r.active && r.trackStock) ?? [];
  const products = catalog.data?.products.filter((p) => p.active) ?? [];
  const error = catalog.error ?? day.error;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
        <DatePicker withStepper value={date} onChange={setDate} className="w-52" />
        {day.data?.locked && (
          <Alert className="w-auto flex-1 py-1.5">
            <Lock />
            <AlertDescription>Bu oy yopilgan — faqat ko'rish mumkin.</AlertDescription>
          </Alert>
        )}
      </div>
      {(catalog.isLoading || day.isLoading) && <PageSkeleton />}
      {error && <ErrorState error={error} onRetry={() => void day.refetch()} />}
      {day.data && catalog.data && (
        <DailyWarehouseForm
          key={`${day.data.date}|${JSON.stringify(day.data.raw_in)}|${JSON.stringify(day.data.product_sale)}|${day.data.locked}`}
          day={day.data}
          raws={raws}
          products={products}
          rawHeader={settings.data?.warehouse.rawHeader ?? ''}
          productHeader={settings.data?.warehouse.productHeader ?? ''}
        />
      )}
    </div>
  );
}

function OpeningsTab() {
  const [ym, setYm] = useState<YearMonth>(currentYearMonth);
  const catalog = useCatalog();
  const period = usePeriod(ym);
  const raws = catalog.data?.raws.filter((r) => r.active && r.trackStock) ?? [];
  const products = catalog.data?.products.filter((p) => p.active) ?? [];

  return (
    <div className="grid gap-4">
      <div>
        <MonthPicker value={ym} onChange={setYm} />
      </div>
      {(catalog.isLoading || period.isLoading) && <TableSkeleton rows={10} cols={3} />}
      {period.error && <ErrorState error={period.error} onRetry={() => void period.refetch()} />}
      {period.data && catalog.data && (
        <OpeningsPanel
          key={`${ym.year}-${ym.month}|${JSON.stringify(period.data.rawOpening)}|${JSON.stringify(period.data.productOpening)}`}
          ym={ym}
          period={period.data}
          raws={raws}
          products={products}
        />
      )}
    </div>
  );
}

export default function WarehousePage() {
  return (
    <div>
      <PageHeader title="Ombor" description="Kunlik xom ashyo kirimi, mahsulot sotuvi va oy boshi qoldiqlari." />
      <Tabs defaultValue="daily">
        <TabsList className="mb-4">
          <TabsTrigger value="daily">Kunlik kirim / sotuv</TabsTrigger>
          <TabsTrigger value="openings">Oy boshi qoldiqlari</TabsTrigger>
        </TabsList>
        <TabsContent value="daily">
          <DailyTab />
        </TabsContent>
        <TabsContent value="openings">
          <OpeningsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
