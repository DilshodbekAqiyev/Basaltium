import { Download, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError, errorMessage } from '@/lib/api';
import { downloadShiftSheet, printShiftSheet, type ShiftSheetRef } from './shiftSheet';

/** Excel download and printing of the shift's daily sheets; their sign-off lines are edited in Settings. */
export function ShiftSheetActions({ shiftRef }: { shiftRef: ShiftSheetRef }) {
  const [busy, setBusy] = useState<'excel' | 'print' | null>(null);

  const run = async (kind: 'excel' | 'print') => {
    setBusy(kind);
    try {
      if (kind === 'excel') await downloadShiftSheet(shiftRef);
      else if (!(await printShiftSheet(shiftRef))) toast.error("Chop oynasi ochilmadi. Brauzerda qalqib chiquvchi oynalarga ruxsat bering.");
    } catch (error) {
      if (!(error instanceof ApiError && error.isUnauthenticated)) toast.error(errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
      <span className="text-sm font-medium">Kunlik hisobot varag'i</span>
      <Button type="button" variant="outline" className="h-10" disabled={busy !== null} onClick={() => void run('excel')}>
        {busy === 'excel' ? <Loader2 className="animate-spin" /> : <Download />} Excel
      </Button>
      <Button type="button" variant="outline" className="h-10" disabled={busy !== null} onClick={() => void run('print')}>
        {busy === 'print' ? <Loader2 className="animate-spin" /> : <Printer />} Chop etish
      </Button>
      <span className="text-xs text-muted-foreground">Saqlangan ma'lumotlar bo'yicha. Imzo qatorlari: Sozlamalar → Hisobot matnlari.</span>
    </div>
  );
}
