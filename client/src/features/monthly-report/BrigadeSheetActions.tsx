import { Download, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBrigades } from '@/hooks/useReference';
import { ApiError, errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';

/** Value of the "every brigade" choice; the sheet itself needs one brigade, so Excel and print wait for a pick. */
export const ALL_BRIGADES = 'all';

type Props = {
  ym: YearMonth;
  title: string;
  brigade: string;
  onBrigadeChange: (brigade: string) => void;
  /** Offers an "every brigade" choice, used to filter the report on screen. */
  allowAll?: boolean;
  download: (ym: YearMonth, brigade: number) => Promise<void>;
  /** Resolves false when the browser blocked the print window. */
  print: (ym: YearMonth, brigade: number) => Promise<boolean>;
};

/** Excel download and printing of one brigade's sheet; its sign-off texts are edited in Settings. */
export function BrigadeSheetActions({ ym, title, brigade, onBrigadeChange, allowAll = false, download, print }: Props) {
  const { coreBrigades } = useBrigades();
  const noSheet = brigade === ALL_BRIGADES;
  const [busy, setBusy] = useState<'excel' | 'print' | null>(null);

  const run = async (kind: 'excel' | 'print') => {
    setBusy(kind);
    try {
      if (kind === 'excel') await download(ym, Number(brigade));
      else if (!(await print(ym, Number(brigade)))) toast.error("Chop oynasi ochilmadi. Brauzerda qalqib chiquvchi oynalarga ruxsat bering.");
    } catch (error) {
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <span className="text-sm font-medium">{title}</span>
      <Select value={brigade} onValueChange={onBrigadeChange}>
        <SelectTrigger aria-label="Brigada" className="h-10 w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {allowAll && <SelectItem value={ALL_BRIGADES}>Barcha brigadalar</SelectItem>}
          {coreBrigades.map((b) => (
            <SelectItem key={b.number} value={String(b.number)}>
              {b.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" variant="outline" className="h-10" disabled={busy !== null || noSheet} onClick={() => void run('excel')}>
        {busy === 'excel' ? <Loader2 className="animate-spin" /> : <Download />} Excel
      </Button>
      <Button type="button" variant="outline" className="h-10" disabled={busy !== null || noSheet} onClick={() => void run('print')}>
        {busy === 'print' ? <Loader2 className="animate-spin" /> : <Printer />} Chop etish
      </Button>
      <span className="text-xs text-muted-foreground">Tasdiqlovchi va imzo qatorlari: Sozlamalar → Hisobot matnlari.</span>
    </div>
  );
}
