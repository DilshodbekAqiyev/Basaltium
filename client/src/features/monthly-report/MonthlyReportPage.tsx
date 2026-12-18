import { FileSpreadsheet, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades, useSettings } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { currentYearMonth, monthLabel } from '@/lib/dates';
import { formatTons } from '@/lib/format';
import { useMonthReport, usePeriod } from './api';
import { hideCoreBrigades } from './hideBrigades';
import { ALL_BRIGADES, BrigadeSheetActions } from './BrigadeSheetActions';
import { downloadBrigadeProduct, printBrigadeProduct } from './brigadeProductSheet';
import { downloadBrigadeRaw, printBrigadeRaw } from './brigadeRawSheet';
import { ExtraBrigadesReport } from './ExtraBrigadesReport';
import { LockControl } from './LockControl';
import { ProductReport } from './ProductReport';
import { RawReport } from './RawReport';

const DEFAULT_WAREHOUSE_CODE = 'С';

export default function MonthlyReportPage() {
  const t = useT();
  const { can } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [rawBrigade, setRawBrigade] = useState(ALL_BRIGADES);
  const [productBrigade, setProductBrigade] = useState(ALL_BRIGADES);
  const [tab, setTab] = useState<'raw' | 'product'>('raw');
  const report = useMonthReport(ym);
  const period = usePeriod(ym);
  const settings = useSettings();
  const { coreBrigades: brigades } = useBrigades();
  // Stable identity so the memoized report grids skip re-rendering when nothing they show changed.
  const visibleKey = brigades.map((b) => (b.inReport ? '1' : '0')).join('');
  const codesKey = JSON.stringify(brigades.filter((b) => b.inReport).map((b) => b.code));
  const brigadeCodes = useMemo(() => JSON.parse(codesKey) as string[], [codesKey]);
  const rawCode = settings.data?.warehouse.rawCode || DEFAULT_WAREHOUSE_CODE;
  const productCode = settings.data?.warehouse.productCode || DEFAULT_WAREHOUSE_CODE;
  const rawData = report.data;
  const data = useMemo(() => rawData && hideCoreBrigades(rawData, [...visibleKey].map((c) => c === '1')), [rawData, visibleKey]);
  const locked = period.data?.locked ?? data?.locked ?? false;
  const isEmpty = data !== undefined && data.rawSections.every((s) => s.rows.length === 0) && data.productSections.every((s) => s.rows.length === 0);

  return (
    <div>
      <PageHeader
        title={t('report.title')}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {monthLabel(ym)}
            {data && <span className="num">{t('report.totalTons', { tons: formatTons(data.producedTons) })}</span>}
            {locked && (
              <Badge variant="secondary">
                <Lock /> {t('report.closed')}
              </Badge>
            )}
          </span>
        }
        actions={
          <>
            <MonthPicker value={ym} onChange={setYm} />
            {can('periodLock', 'update') && period.data && <LockControl ym={ym} locked={locked} />}
            {tab === 'raw' ? (
              <BrigadeSheetActions ym={ym} brigade={rawBrigade} onBrigadeChange={setRawBrigade} download={downloadBrigadeRaw} print={printBrigadeRaw} />
            ) : (
              <BrigadeSheetActions ym={ym} brigade={productBrigade} onBrigadeChange={setProductBrigade} download={downloadBrigadeProduct} print={printBrigadeProduct} />
            )}
          </>
        }
      />
      {report.isLoading && <TableSkeleton rows={12} cols={8} />}
      {report.error && !data && <ErrorState error={report.error} onRetry={() => void report.refetch()} />}
      {isEmpty && <EmptyState icon={FileSpreadsheet} title={t('report.emptyTitle')} description={t('report.emptyHint')} />}
      {data && !isEmpty && (
        <Tabs value={tab} onValueChange={(v) => setTab(v === "product" ? "product" : "raw")} className={report.isPlaceholderData ? 'opacity-60' : undefined}>
          <TabsList className="mb-3 group-data-horizontal/tabs:h-11">
            <TabsTrigger value="raw" className="px-4">
              {t('report.tabRaw')}
            </TabsTrigger>
            <TabsTrigger value="product" className="px-4">
              {t('report.tabProduct')}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="raw">
            <RawReport
              report={data}
              warehouseCode={rawCode}
              brigadeCodes={brigadeCodes}
              brigade={rawBrigade === ALL_BRIGADES ? null : Number(rawBrigade)}
            />
          </TabsContent>
          <TabsContent value="product">
            <ProductReport
              report={data}
              warehouseCode={productCode}
              brigadeCodes={brigadeCodes}
              brigade={productBrigade === ALL_BRIGADES ? null : Number(productBrigade)}
            />
          </TabsContent>
          <p className="mt-2 text-xs text-muted-foreground">
            {t('report.dayHint', { warehouse: rawCode, brigades: brigadeCodes.join(', ') })}
          </p>
        </Tabs>
      )}
      {data?.extraBrigades && <ExtraBrigadesReport extras={data.extraBrigades} coreTons={data.producedTons} />}
    </div>
  );
}
