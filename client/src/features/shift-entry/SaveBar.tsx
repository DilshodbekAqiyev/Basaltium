import { Loader2, RotateCcw, Save } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Props = {
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onReset: () => void;
  summary: ReactNode;
  saveLabel?: string;
};

/** Sticky bottom action bar — always reachable with a thumb on the shop floor. */
export function SaveBar({ isDirty, isSaving, onSave, onReset, summary, saveLabel = 'Saqlash' }: Props) {
  return (
    <div className="sticky bottom-0 z-20 -mx-3 mt-4 border-t bg-background/95 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 text-sm">
          <div className={cn('text-xs font-medium', isDirty ? 'text-warning' : 'text-muted-foreground')} aria-live="polite">
            {isDirty ? "Saqlanmagan o'zgarishlar bor" : 'Barcha o‘zgarishlar saqlangan'}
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
