import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Field } from '@/components/common/Field';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type Option = { value: string; extra: string };

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Values remembered from earlier nakladnoys; a value picked from the list may carry an extra (address, phone). */
  options: Option[];
  /** Called when the typed text equals a remembered value, so its extra can fill a neighbouring field. */
  onMatch?: (extra: string) => void;
  error?: string;
  help?: string;
  className?: string;
};

/**
 * Text input with a list of earlier values: pick one, or just type a new one (it is remembered on save).
 * The list is drawn by the app (not the browser's own datalist popup) so it follows the theme and can show the extra.
 */
export function LookupField({ id, label, value, onChange, options, onMatch, error, help, className }: Props) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // A field that already holds a remembered value offers every value, so another one can be picked instead.
  const typed = options.some((o) => o.value === value) ? '' : value.trim().toLowerCase();
  const shown = options.filter((o) => typed === '' || o.value.toLowerCase().includes(typed));
  const visible = open && shown.length > 0;
  const optionId = (index: number): string => `${listId}-${index}`;

  useEffect(() => {
    if (visible && active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
    // optionId is derived from listId only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, active]);

  const handleChange = (next: string) => {
    onChange(next);
    const match = options.find((o) => o.value === next);
    if (match && match.extra) onMatch?.(match.extra);
  };

  const pick = (option: Option) => {
    handleChange(option.value);
    setOpen(false);
    setActive(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (shown.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + shown.length) % shown.length);
    } else if (event.key === 'Enter' && visible && active >= 0 && shown[active]) {
      event.preventDefault();
      pick(shown[active]);
    }
  };

  return (
    <Field id={id} label={label} error={error} help={help} className={className}>
      <div className="relative">
        <Input
          id={id}
          className="h-11"
          role="combobox"
          aria-expanded={visible}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={visible && active >= 0 ? optionId(active) : undefined}
          autoComplete="off"
          value={value}
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            handleChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
        />
        {visible && (
          <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md">
            {shown.map((option, index) => (
              <li
                key={option.value}
                id={optionId(index)}
                role="option"
                aria-selected={option.value === value}
                className={cn('cursor-pointer rounded-md px-2.5 py-2 text-sm', index === active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/60')}
                // mousedown (not click) so the input keeps focus and its blur does not close the list before the pick
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(option);
                }}
                onMouseEnter={() => setActive(index)}
              >
                <div className="truncate">{option.value}</div>
                {option.extra && <div className="truncate text-xs text-muted-foreground">{option.extra}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Field>
  );
}
