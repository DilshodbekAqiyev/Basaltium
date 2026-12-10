import { Download, Loader2, Printer, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { ApiError, errorMessage } from '@/lib/api';
import type { YearMonth } from '@/lib/dates';
import { downloadMonthExport } from './api';

/** Value of the "every brigade" choice; it filters the report on screen and downloads the whole month's workbook. */
export const ALL_BRIGADES = 'all';

type Props = {
  ym: YearMonth;
  brigade: string;
  onBrigadeChange: (brigade: string) => void;
  /** Downloads one brigade's own sheet. */
  download: (ym: YearMonth, brigade: number) => Promise<void>;
  /** Resolves false when the browser blocked the print window. */
  print: (ym: YearMonth, brigade: number) => Promise<boolean>;
};

/**
 * Brigade filter with Excel and print, one control group for the page header. A brigade picks its own
 * sheet (its sign-off texts are edited in Settings); "every brigade" downloads the whole month's workbook.
 */
export function BrigadeSheetActions({ ym, brigade, onBrigadeChange, download, print }: Props) {
  const t = useT();
  const { coreBrigades } = useBrigades();
  const allBrigades = brigade === ALL_BRIGADES;
  const [busy, setBusy] = useState<'excel' | 'print' | null>(null);

  const run = async (kind: 'excel' | 'print') => {
    setBusy(kind);
    try {
      if (kind === 'excel') await (allBrigades ? downloadMonthExport(ym) : download(ym, Number(brigade)));
      else if (!(await print(ym, Number(brigade)))) toast.error(t('sheet.popupBlocked'));
    } catch (error) {
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      role="group"
      aria-label={t('bsheet.group')}
      title={t('bsheet.hint')}
      className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-card p-1 shadow-xs"
    >
      <Select value={brigade} onValueChange={onBrigadeChange}>
        <SelectTrigger aria-label={t('entry.brigade')} className="h-9 w-44 border-0 bg-muted/60 shadow-none">
          <Users className="size-4 text-primary" aria-hidden />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_BRIGADES}>{t('history.allBrigades')}</SelectItem>
          {coreBrigades.map((b) => (
            <SelectItem key={b.number} value={String(b.number)}>
              {b.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button type="button" className="h-9" disabled={busy !== null} aria-busy={busy === 'excel'} onClick={() => void run('excel')}>
        {busy === 'excel' ? <Loader2 className="animate-spin" /> : <Download />} {t('sheet.excel')}
      </Button>
      <Button type="button" variant="outline" className="h-9" disabled={busy !== null || allBrigades} onClick={() => void run('print')}>
        {busy === 'print' ? <Loader2 className="animate-spin" /> : <Printer />} {t('sheet.print')}
      </Button>
    </div>
  );
}
