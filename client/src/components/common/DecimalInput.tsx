import type { ComponentProps, KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { isValidDecimalInput } from '@/lib/format';
import { cn } from '@/lib/utils';

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onValueChange: (value: string) => void;
  allowNegative?: boolean;
};

const DECIMAL_SELECTOR = 'input[inputmode="decimal"]:not([disabled]):not([readonly])';

/** Enter jumps to the next quantity field of the same form instead of submitting it. */
function focusNextDecimal(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  const { form } = event.currentTarget;
  if (!form) return;
  event.preventDefault();
  const fields = Array.from(form.querySelectorAll<HTMLInputElement>(DECIMAL_SELECTOR));
  const next = fields[fields.indexOf(event.currentTarget) + 1];
  next?.focus();
}

/** Text input for quantities: decimal keypad on phones, accepts comma or dot, tabular digits. */
export function DecimalInput({ value, onValueChange, allowNegative = false, className, onKeyDown, onFocus, ...props }: Props) {
  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      enterKeyHint="next"
      value={value}
      onChange={(event) => {
        const next = event.target.value;
        if (isValidDecimalInput(next, allowNegative)) onValueChange(next);
      }}
      onFocus={(event) => {
        const el = event.currentTarget;
        // Deferred: mobile browsers place the caret after the focus event and would undo an immediate select().
        requestAnimationFrame(() => {
          if (document.activeElement === el) el.setSelectionRange(0, el.value.length);
        });
        onFocus?.(event);
      }}
      onKeyDown={(event) => {
        focusNextDecimal(event);
        onKeyDown?.(event);
      }}
      className={cn('num scroll-mt-20 scroll-mb-28 text-right', className)}
    />
  );
}
