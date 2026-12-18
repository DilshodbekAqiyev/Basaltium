import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DatePicker } from '@/components/common/DatePicker';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, TableSkeleton } from '@/components/common/States';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/useAuth';
import { usePeriod } from '@/features/monthly-report/api';
import { ShiftFormSkeleton } from '@/features/shift-entry/ShiftFormSkeleton';
import { useT } from '@/i18n/store';
import { useCatalog, useSettings } from '@/hooks/useReference';
import { currentYearMonth, todayYmd, type YearMonth } from '@/lib/dates';
import { useWarehouseDay } from './api';
import { DailyWarehouseForm } from './DailyWarehouseForm';
import { OpeningsPanel } from './OpeningsPanel';
import { ReceiptsPanel } from './ReceiptsPanel';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^(\d{4})-(\d{2})$/;
const TABS = ['receipts', 'daily', 'openings'] as const;
type Tab = (typeof TABS)[number];

function parseMonth(raw: string | null): YearMonth | null {
  const match = raw ? MONTH_RE.exec(raw) : null;
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month } : null;
}

/**
 * Date, month and tab live in the URL (?tab&date&month) so the unsaved-changes blocker
 * also guards switching them, and reloads keep the selection.
 */
function useWarehouseParams() {
  const [params, setParams] = useSearchParams();
  // Fallbacks are frozen at mount so a midnight rollover does not swap the open form.
  const [fallbackDate] = useState(todayYmd);
  const [fallbackMonth] = useState(currentYearMonth);
  const dateParam = params.get('date');
  const tabParam = params.get('tab');
  const date = dateParam && DATE_RE.test(dateParam) ? dateParam : fallbackDate;
  const ym = parseMonth(params.get('month')) ?? fallbackMonth;
  const tab: Tab = TABS.find((t) => t === tabParam) ?? 'receipts';

  const update = (patch: Record<string, string>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) next.set(key, value);
      return next;
    });

  return {
    date,
    ym,
    tab,
    setDate: (value: string) => update({ date: value }),
    setYm: (value: YearMonth) => update({ month: `${value.year}-${String(value.month).padStart(2, '0')}` }),
    setTab: (value: string) => update({ tab: value }),
  };
}

function DailyTab({ date, onDateChange }: { date: string; onDateChange: (date: string) => void }) {
  const t = useT();
  const catalog = useCatalog();
  const settings = useSettings();
  const day = useWarehouseDay(date);
  const raws = catalog.data?.raws.filter((r) => r.active && r.trackStock) ?? [];
  const products = catalog.data?.products.filter((p) => p.active && !p.testOnly) ?? [];
  const error = catalog.error ?? day.error;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
        <DatePicker withStepper value={date} onChange={onDateChange} className="w-52" />
        {day.data?.locked && (
          <Alert className="w-auto flex-1 py-1.5">
            <Lock />
            <AlertDescription>{t('wh.monthLocked')}</AlertDescription>
          </Alert>
        )}
      </div>
      {!error && (catalog.isLoading || day.isLoading) && <ShiftFormSkeleton />}
      {error && (
        <ErrorState
          error={error}
          onRetry={() => {
            void catalog.refetch();
            void day.refetch();
          }}
        />
      )}
      {day.data && catalog.data && (
        <DailyWarehouseForm
          key={day.data.date}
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

function OpeningsTab({ ym, onYmChange }: { ym: YearMonth; onYmChange: (ym: YearMonth) => void }) {
  const catalog = useCatalog();
  const period = usePeriod(ym);
  const raws = catalog.data?.raws.filter((r) => r.active && r.trackStock) ?? [];
  const products = catalog.data?.products.filter((p) => p.active && !p.testOnly) ?? [];
  const error = catalog.error ?? period.error;

  return (
    <div className="grid gap-4">
      <div>
        <MonthPicker value={ym} onChange={onYmChange} />
      </div>
      {!error && (catalog.isLoading || period.isLoading) && <TableSkeleton rows={10} cols={3} />}
      {error && (
        <ErrorState
          error={error}
          onRetry={() => {
            void catalog.refetch();
            void period.refetch();
          }}
        />
      )}
      {period.data && catalog.data && (
        <OpeningsPanel key={`${ym.year}-${ym.month}`} ym={ym} period={period.data} raws={raws} products={products} />
      )}
    </div>
  );
}

export default function WarehousePage() {
  const t = useT();
  const { date, ym, tab, setDate, setYm, setTab } = useWarehouseParams();
  const { canEditReceipts } = useAuth();
  return (
    <div>
      <PageHeader title={t('wh.title')} description={t('wh.description')} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 max-w-full flex-wrap group-data-horizontal/tabs:h-auto group-data-horizontal/tabs:min-h-11">
          <TabsTrigger value="receipts" className="px-4">
            {t('wh.tabReceipts')}
          </TabsTrigger>
          <TabsTrigger value="daily" className="px-4">
            {t('wh.tabDaily')}
          </TabsTrigger>
          <TabsTrigger value="openings" className="px-4">
            {t('wh.tabOpenings')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="receipts">
          <ReceiptsPanel canEdit={canEditReceipts} />
        </TabsContent>
        <TabsContent value="daily">
          <DailyTab date={date} onDateChange={setDate} />
        </TabsContent>
        <TabsContent value="openings">
          <OpeningsTab ym={ym} onYmChange={setYm} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
