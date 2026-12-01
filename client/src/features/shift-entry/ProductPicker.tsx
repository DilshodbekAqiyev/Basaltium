import { Plus, Search } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { ProductDto } from '@/lib/types';
import { productSpec } from './calc';
import { NewGradeDialog } from './NewGradeDialog';

type Props = {
  /** Active catalog products that are not shown as rows yet. */
  available: ProductDto[];
  knownIds: ReadonlySet<string>;
  onPick: (product: ProductDto) => void;
};

function matches(product: ProductDto, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${product.name} ${productSpec(product)} ${product.density}`.toLowerCase().includes(q);
}

/** Searchable list of catalog grades plus a way to add a new grade to the shared catalog. */
export function ProductPicker({ available, knownIds, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  // Set when a choice closes the popover: focus then goes to the new row, not back to the trigger.
  const picked = useRef(false);
  const listId = useId();
  const filtered = available.filter((p) => matches(p, query));

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) setQuery('');
  };

  const pick = (product: ProductDto) => {
    picked.current = true;
    setOpen(false);
    onPick(product);
  };

  const focusOption = (index: number) => {
    const options = document.getElementById(listId)?.querySelectorAll<HTMLElement>('[role="option"]');
    options?.[Math.max(0, Math.min(index, options.length - 1))]?.focus();
  };

  // Options are focusable list items: arrows move between them, Enter/Space picks.
  const handleOptionKey = (event: KeyboardEvent<HTMLLIElement>, product: ProductDto) => {
    const index = filtered.findIndex((p) => p.id === product.id);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pick(product);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption(index + (event.key === 'ArrowDown' ? 1 : -1));
    }
  };

  const openNewGrade = () => {
    picked.current = true;
    setOpen(false);
    setDialogKey((k) => k + 1);
    setDialogOpen(true);
  };

  return (
    <>
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" className="h-10 w-full sm:w-auto" aria-haspopup="dialog">
            <Plus aria-hidden /> Mahsulot qo'shish
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(26rem,calc(100vw-2rem))] p-2"
          onCloseAutoFocus={(event) => {
            if (picked.current) event.preventDefault();
            picked.current = false;
          }}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && filtered[0]) {
                  e.preventDefault();
                  pick(filtered[0]);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  focusOption(0);
                }
              }}
              placeholder="Marka qidirish (П-100, 1200…)"
              aria-label="Marka qidirish"
              aria-controls={listId}
              className="h-10 pl-8"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Markalar" className="max-h-72 overflow-y-auto">
            {filtered.map((p) => (
              <li
                key={p.id}
                role="option"
                aria-selected={false}
                tabIndex={0}
                onClick={() => pick(p)}
                onKeyDown={(e) => handleOptionKey(e, p)}
                className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-md px-2 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <span className="text-sm font-medium">
                  {p.name}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">{PRODUCT_SECTION_LABELS[p.section]}</span>
                </span>
                <span className="text-xs text-muted-foreground">{productSpec(p)}</span>
              </li>
            ))}
          </ul>
          {filtered.length === 0 && (
            <p className="px-2 py-3 text-center text-sm text-muted-foreground" role="status">
              {available.length === 0 ? "Barcha markalar qo'shilgan" : 'Topilmadi'}
            </p>
          )}
          <div className="border-t pt-2">
            <Button type="button" variant="ghost" className="h-10 w-full justify-start" onClick={openNewGrade}>
              <Plus aria-hidden /> Yangi marka qo'shish
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <NewGradeDialog key={dialogKey} open={dialogOpen} onOpenChange={setDialogOpen} knownIds={knownIds} onCreated={onPick} />
    </>
  );
}
