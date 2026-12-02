import { Download, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBrigades } from '@/hooks/useReference';
import { ApiError, errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { downloadBrigadeRaw, printBrigadeRaw } from './brigadeRawSheet';

/** Excel download and printing of one brigade's raw-material sheet; its sign-off texts are edited in Settings. */
export function BrigadeRawActions({ ym }: { ym: YearMonth }) {
  const { coreBrigades } = useBrigades();
  const [brigade, setBrigade] = useState('1');
  const [busy, setBusy] = useState<'excel' | 'print' | null>(null);

  const run = async (kind: 'excel' | 'print') => {
    setBusy(kind);
    try {
      if (kind === 'excel') await downloadBrigadeRaw(ym, Number(brigade));
      else if (!(await printBrigadeRaw(ym, Number(brigade)))) toast.error("Chop oynasi ochilmadi. Brauzerda qalqib chiquvchi oynalarga ruxsat bering.");
    } catch (error) {
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <span className="text-sm font-medium">Brigada varag'i (imzo uchun)</span>
      <Select value={brigade} onValueChange={setBrigade}>
        <SelectTrigger aria-label="Brigada" className="h-10 w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {coreBrigades.map((b) => (
            <SelectItem key={b.number} value={String(b.number)}>
              {b.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" variant="outline" className="h-10" disabled={busy !== null} onClick={() => void run('excel')}>
        {busy === 'excel' ? <Loader2 className="animate-spin" /> : <Download />} Excel
      </Button>
      <Button type="button" variant="outline" className="h-10" disabled={busy !== null} onClick={() => void run('print')}>
        {busy === 'print' ? <Loader2 className="animate-spin" /> : <Printer />} Chop etish
      </Button>
      <span className="text-xs text-muted-foreground">Tasdiqlovchi va imzo qatorlari: Sozlamalar → Hisobot matnlari.</span>
    </div>
  );
}
