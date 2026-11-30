import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { isValidDecimalInput } from '@/lib/format';
import { cn } from '@/lib/utils';

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onValueChange: (value: string) => void;
  allowNegative?: boolean;
};

/** Text input for quantities: decimal keypad on phones, accepts comma or dot, tabular digits. */
export function DecimalInput({ value, onValueChange, allowNegative = false, className, ...props }: Props) {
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
      onFocus={(event) => event.currentTarget.select()}
      className={cn('num text-right', className)}
    />
  );
}
