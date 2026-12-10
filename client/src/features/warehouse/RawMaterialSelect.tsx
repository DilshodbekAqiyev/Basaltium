import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useT } from '@/i18n/store';
import { RAW_SECTION_LABELS } from '@/lib/labels';
import type { RawMaterialDto, RawSection } from '@/lib/types';
import { cn } from '@/lib/utils';

type Props = {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  raws: RawMaterialDto[];
  placeholder?: string;
  /** Extra first option that clears the choice (filters), e.g. "Barcha xom ashyo". */
  allLabel?: { value: string; label: string };
  invalid?: boolean;
  className?: string;
};

const SECTION_ORDER: RawSection[] = ['stone', 'chemical', 'utility'];

/** Raw materials grouped by section, full names visible (they wrap) with the unit beside each. */
export function RawMaterialSelect({ id, value, onValueChange, raws, placeholder, allLabel, invalid, className }: Props) {
  const t = useT();
  const groups = SECTION_ORDER.map((section) => ({
    section,
    items: raws.filter((r) => r.section === section).sort((a, b) => a.order - b.order),
  })).filter((g) => g.items.length > 0);
  const selected = raws.find((r) => r.id === value);

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger id={id} className={cn('h-11 w-full', className)} aria-invalid={invalid} title={selected?.name}>
        <SelectValue placeholder={placeholder ?? t('wh.rc.pickItem')} />
      </SelectTrigger>
      <SelectContent position="popper" sideOffset={4} className="max-h-80 w-(--radix-select-trigger-width) min-w-72">
        {allLabel && <SelectItem value={allLabel.value}>{allLabel.label}</SelectItem>}
        {groups.map((group) => (
          <SelectGroup key={group.section}>
            <SelectLabel className="pt-2 text-[11px] font-semibold tracking-wide uppercase">{RAW_SECTION_LABELS[group.section]}</SelectLabel>
            {group.items.map((r) => (
              <SelectItem key={r.id} value={r.id} className="items-start py-2">
                <span className="leading-snug whitespace-normal">
                  {r.name} <span className="text-muted-foreground">({r.unit})</span>
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
