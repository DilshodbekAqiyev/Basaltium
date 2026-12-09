import { useId } from 'react';
import { Field } from '@/components/common/Field';
import { Input } from '@/components/ui/input';

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Values remembered from earlier nakladnoys; a value picked from the list may carry an extra (address, phone). */
  options: { value: string; extra: string }[];
  /** Called when the typed text equals a remembered value, so its extra can fill a neighbouring field. */
  onMatch?: (extra: string) => void;
  error?: string;
  help?: string;
  className?: string;
};

/** Text input with a list of earlier values: pick one, or just type a new one (it is remembered on save). */
export function LookupField({ id, label, value, onChange, options, onMatch, error, help, className }: Props) {
  const listId = useId();
  const handleChange = (next: string) => {
    onChange(next);
    const match = options.find((o) => o.value === next);
    if (match && match.extra) onMatch?.(match.extra);
  };
  return (
    <Field id={id} label={label} error={error} help={help} className={className}>
      <Input id={id} className="h-11" list={listId} autoComplete="off" value={value} aria-invalid={Boolean(error)} onChange={(e) => handleChange(e.target.value)} />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o.value} value={o.value} />
        ))}
      </datalist>
    </Field>
  );
}
