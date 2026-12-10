import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { DecimalInput } from '@/components/common/DecimalInput';
import { useT } from '@/i18n/store';
import { Button } from '@/components/ui/button';

type Props = {
  id: string;
  name: string;
  meta: ReactNode;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
  aside?: ReactNode;
  /** Shown only while editable: clears the value and hides the row. */
  onRemove?: () => void;
};

/** One quantity row: label on the left, a large decimal input with unit on the right; stacks on phones. */
export function EntryRow({ id, name, meta, unit, value, onChange, readOnly, aside, onRemove }: Props) {
  const t = useT();
  const inputId = `qty-${id}`;
  return (
    <li className="grid gap-2 px-3 py-3 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4 sm:px-4">
      <div className="min-w-0">
        <label htmlFor={inputId} className="block text-sm leading-snug font-medium">
          {name}
        </label>
        <div className="mt-0.5 text-xs text-muted-foreground">{meta}</div>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative flex-1 sm:w-40 sm:flex-none">
          <DecimalInput
            id={inputId}
            value={value}
            onValueChange={onChange}
            readOnly={readOnly}
            aria-label={`${name} (${unit})`}
            placeholder="0"
            className="h-11 pr-14 text-base font-medium read-only:bg-muted/50"
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
            {unit}
          </span>
        </div>
        {aside && <div className="w-28 shrink-0 text-right sm:w-32">{aside}</div>}
        {onRemove && !readOnly && (
          <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0 text-muted-foreground" onClick={onRemove} aria-label={t('entry.removeRow', { name })}>
            <X aria-hidden />
          </Button>
        )}
      </div>
    </li>
  );
}
