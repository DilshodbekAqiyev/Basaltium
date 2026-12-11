import { ErrorState } from '@/components/common/States';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useT } from '@/i18n/store';
import type { YearMonth } from '@/lib/dates';
import { useInsights } from '../api';
import { PeopleTab } from './PeopleTab';
import { ProductionTab } from './ProductionTab';
import { SalesTab } from './SalesTab';

/** Extra statistics under the dashboard: only mounted for roles that may see the warehouse figures. */
export function InsightsSection({ ym }: { ym: YearMonth }) {
  const t = useT();
  const { data, error, refetch, isPlaceholderData } = useInsights(ym, true);
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="font-heading text-lg font-semibold tracking-tight">{t('ins.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('ins.description')}</p>
      </div>
      {error && !data && <ErrorState error={error} onRetry={() => void refetch()} />}
      {!data && !error && <Skeleton className="h-64 w-full rounded-xl" />}
      {data && (
        <Tabs defaultValue="production" className={isPlaceholderData ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <TabsList>
            <TabsTrigger value="production">{t('ins.tab.production')}</TabsTrigger>
            <TabsTrigger value="sales">{t('ins.tab.sales')}</TabsTrigger>
            <TabsTrigger value="people">{t('ins.tab.people')}</TabsTrigger>
          </TabsList>
          <TabsContent value="production" className="mt-3">
            <ProductionTab data={data.production} />
          </TabsContent>
          <TabsContent value="sales" className="mt-3">
            <SalesTab data={data.operations} />
          </TabsContent>
          <TabsContent value="people" className="mt-3">
            <PeopleTab data={data.operations} />
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}
