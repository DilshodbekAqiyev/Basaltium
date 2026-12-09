import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/common/PageHeader';
import { todayYmd } from '@/lib/dates';
import { StockPanel } from './StockPanel';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Finished-goods stock day by day, for the warehouse manager and the sales department. The date lives in the URL (?date). */
export default function StockPage() {
  const [params, setParams] = useSearchParams();
  // The fallback is frozen at mount so a midnight rollover does not swap the open day.
  const [fallbackDate] = useState(todayYmd);
  const dateParam = params.get('date');
  const date = dateParam && DATE_RE.test(dateParam) ? dateParam : fallbackDate;

  const setDate = (value: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('date', value);
      return next;
    });

  return (
    <div>
      <PageHeader title="Tayyor mahsulot qoldig'i" description="Ombordagi tayyor mahsulot kun bo'yicha: kun boshiga, ishlab chiqarilgan, sotilgan va kun oxiriga qoldiq." />
      <StockPanel date={date} onDateChange={setDate} />
    </div>
  );
}
