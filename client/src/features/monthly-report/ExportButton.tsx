import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBrigades } from '@/hooks/useReference';
import { ApiError, errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { downloadMonthExport } from './api';

export function ExportButton({ ym }: { ym: YearMonth }) {
  const [isBusy, setIsBusy] = useState(false);
  const [texts, setTexts] = useState('common');
  const { coreBrigades } = useBrigades();

  const handleClick = async () => {
    setIsBusy(true);
    try {
      await downloadMonthExport(ym, texts === 'common' ? undefined : Number(texts));
    } catch (error) {
      // 401 is handled globally (redirect to /login); everything else is reported here.
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <>
      <Select value={texts} onValueChange={setTexts}>
        <SelectTrigger aria-label="Excel matnlari" className="h-11 w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="common">Umumiy matn</SelectItem>
          {coreBrigades.map((b) => (
            <SelectItem key={b.number} value={String(b.number)}>
              {b.name} matni
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" size="lg" disabled={isBusy} aria-busy={isBusy} onClick={() => void handleClick()}>
        {isBusy ? <Loader2 className="animate-spin" /> : <Download />}
        {isBusy ? 'Tayyorlanmoqda…' : 'Excelga yuklab olish'}
      </Button>
    </>
  );
}
