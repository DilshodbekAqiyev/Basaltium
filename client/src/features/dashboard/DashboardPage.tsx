import { Lock } from 'lucide-react';
import { useState } from 'react';
import { MonthPicker } from '@/components/common/MonthPicker';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { currentYearMonth, monthLabel } from '@/lib/dates';
import { useDashboard } from './api';
import { BrigadeComparison } from './BrigadeComparison';
import { DailyProduction } from './DailyProduction';
import { InsightsSection } from './insights/InsightsSection';
import { KpiCards } from './KpiCards';
import { NormsTable } from './NormsTable';
import { PayrollCards } from './PayrollCards';
import { PlanCard } from './PlanCard';
import { WarehouseCards } from './WarehouseCards';

export default function DashboardPage() {
  const t = useT();
  const [ym, setYm] = useState(currentYearMonth);
  const { can } = useAuth();
  const { data, isLoading, error, refetch, isPlaceholderData } = useDashboard(ym);

  return (
    <div>
      <PageHeader
        title={t('dashboard.title')}
        description={
          <span className="inline-flex items-center gap-2">
            {t('dashboard.subtitle', { month: monthLabel(ym) })}
            {data?.locked && (
              <Badge variant="secondary">
                <Lock /> {t('dashboard.locked')}
              </Badge>
            )}
          </span>
        }
        actions={<MonthPicker value={ym} onChange={setYm} />}
      />
      {isLoading && <PageSkeleton />}
      {error && !data && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <div className={isPlaceholderData ? 'space-y-4 opacity-60 transition-opacity' : 'space-y-4 transition-opacity'}>
          <KpiCards data={data} />
          <PlanCard year={ym.year} month={ym.month} />
          <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
            <BrigadeComparison brigades={data.brigades} extraBrigades={data.extraBrigades ?? []} />
            <DailyProduction daily={data.daily} />
          </div>
          {data.sales && data.stock && <WarehouseCards sales={data.sales} stock={data.stock} />}
          {data.payroll && <PayrollCards payroll={data.payroll} />}
          <NormsTable norms={data.norms} />
          {data.sales && data.stock && can('dashboard.insights') && <InsightsSection ym={ym} />}
        </div>
      )}
    </div>
  );
}
