import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { downloadMonthExport } from './api';

export function ExportButton({ ym }: { ym: YearMonth }) {
  const [isBusy, setIsBusy] = useState(false);

  const handleClick = async () => {
    setIsBusy(true);
    try {
      await downloadMonthExport(ym);
    } catch (error) {
      // 401 is handled globally (redirect to /login); everything else is reported here.
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Button type="button" size="lg" disabled={isBusy} aria-busy={isBusy} onClick={() => void handleClick()}>
      {isBusy ? <Loader2 className="animate-spin" /> : <Download />}
      {isBusy ? 'Tayyorlanmoqda…' : 'Excelga yuklab olish'}
    </Button>
  );
}
