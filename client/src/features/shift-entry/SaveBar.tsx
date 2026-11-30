import { CheckCircle2, Loader2, RotateCcw, Save } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { formatClock } from '@/lib/dates';

type Props = {
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onReset: () => void;
  summary: ReactNode;
  saveLabel?: string;
  /** Set after a successful save in this session (ISO time, or '' when the server gave none). */
  savedAt?: string | null;
  /** The last save failed and nothing was edited since. */
  hasSaveError?: boolean;
};

function StatusLine({ isDirty, savedAt, hasSaveError }: Pick<Props, 'isDirty' | 'savedAt' | 'hasSaveError'>) {
  if (hasSaveError) {
    return <div className="text-xs font-medium text-destructive">Saqlanmadi — qayta urinib ko'ring</div>;
  }
  if (isDirty) return <div className="text-xs font-medium text-warning-ink">Saqlanmagan o'zgarishlar bor</div>;
  if (savedAt !== null && savedAt !== undefined) {
    return (
      <div className="inline-flex items-center gap-1 text-xs font-medium text-success-ink">
        <CheckCircle2 className="size-3.5" aria-hidden /> Saqlandi · {formatClock(savedAt)}
      </div>
    );
  }
  return <div className="text-xs font-medium text-muted-foreground">Barcha o'zgarishlar saqlangan</div>;
}

/** Sticky bottom action bar — always reachable with a thumb on the shop floor. */
export function SaveBar({ isDirty, isSaving, onSave, onReset, summary, saveLabel = 'Saqlash', savedAt, hasSaveError = false }: Props) {
  return (
    <div
      aria-busy={isSaving}
      className="sticky bottom-0 z-20 -mx-3 mt-4 border-t bg-background/95 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 text-sm">
          <div aria-live="polite">
            <StatusLine isDirty={isDirty} savedAt={savedAt} hasSaveError={hasSaveError} />
          </div>
          <div className="num truncate">{summary}</div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-11"
          aria-label="O'zgarishlarni bekor qilish"
          disabled={!isDirty || isSaving}
          onClick={onReset}
        >
          <RotateCcw />
        </Button>
        <Button type="button" className="h-11 min-w-32 px-5 text-base" disabled={!isDirty || isSaving} onClick={onSave}>
          {isSaving ? <Loader2 className="animate-spin" /> : <Save />}
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}
