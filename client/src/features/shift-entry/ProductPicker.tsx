import { ArrowLeft, Check, Loader2, Plus, Search } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useCreateItem } from '@/features/catalog/api';
import { errorMessage } from '@/lib/api';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { ProductDto, ProductSection } from '@/lib/types';
import { markaBaseName, productSpec, sortName } from './calc';
import { NewGradeDialog } from './NewGradeDialog';

type Props = {
  /** Every selectable catalog product: a marka stays listed after some of its sorts were added. */
  catalog: ProductDto[];
  /** Products already shown as rows in the form. */
  shownIds: ReadonlySet<string>;
  knownIds: ReadonlySet<string>;
  onPick: (product: ProductDto) => void;
};

const SORTS: ProductSection[] = ['main', 'nk', 'sort2', 'sort3'];
const SORT_BUTTON_LABELS: Record<ProductSection, string> = { main: 'Asosiy', nk: 'НК', sort2: '2-sort', sort3: '3-sort' };

/** Ascending by density, then thickness, length, width and pieces per pack. */
const byMarka = (a: ProductDto, b: ProductDto): number =>
  a.density - b.density || a.thickness - b.thickness || a.length - b.length || a.width - b.width || a.perPack - b.perPack;

/** A grade ("marka") is its dimensions and density; the sort is chosen separately. */
const markaKey = (p: ProductDto): string => `${p.density}|${p.length}|${p.width}|${p.thickness}|${p.perPack}|${markaBaseName(p)}`;

function matches(product: ProductDto, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${product.name} ${productSpec(product)} ${product.density}`.toLowerCase().includes(q);
}

/** Searchable list of catalog grades plus a way to add a new grade to the shared catalog. */
export function ProductPicker({ catalog, shownIds, knownIds, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  // Set when a choice closes the popover: focus then goes to the new row, not back to the trigger.
  const picked = useRef(false);
  const listId = useId();
  const [markaId, setMarkaId] = useState<string | null>(null);
  const create = useCreateItem('products');

  // One entry per marka; its sorts that already exist in the catalog are the choices that need no creating.
  const markas = new Map<string, ProductDto>();
  for (const p of catalog) if (!markas.has(markaKey(p))) markas.set(markaKey(p), p);
  const filtered = [...markas.values()].filter((p) => matches(p, query)).sort(byMarka);
  const marka = markaId ? markas.get(markaId) ?? null : null;
  const sortOf = (section: ProductSection): ProductDto | undefined =>
    marka ? catalog.find((p) => markaKey(p) === markaKey(marka) && p.section === section) : undefined;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setQuery('');
      setMarkaId(null);
    }
  };

  const pick = (product: ProductDto) => {
    picked.current = true;
    setOpen(false);
    onPick(product);
  };

  const chooseMarka = (product: ProductDto) => setMarkaId(markaKey(product));

  // A sort that is not in the catalog yet is created with the marka's dimensions; the server returns an existing one as is.
  const chooseSort = (section: ProductSection) => {
    const existing = sortOf(section);
    if (existing) return pick(existing);
    if (!marka) return;
    const { density, length, width, thickness, perPack } = marka;
    create.mutate(
      { density, length, width, thickness, perPack, section, name: sortName(markaBaseName(marka), section) },
      { onSuccess: (product) => pick(product), onError: (error) => toast.error(errorMessage(error)) },
    );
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
      chooseMarka(product);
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
          {marka ? (
          <div className="grid gap-2 p-1">
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => setMarkaId(null)}>
              <ArrowLeft aria-hidden /> Markani o'zgartirish
            </Button>
            <p className="text-sm font-medium">{markaBaseName(marka)}</p>
            <p className="text-xs text-muted-foreground">{marka && productSpec(marka)}</p>
            <p className="text-xs font-semibold text-muted-foreground uppercase">Sortni tanlang</p>
            <div className="grid grid-cols-2 gap-2">
              {SORTS.map((section) => (
                <Button
                  key={section}
                  type="button"
                  variant="outline"
                  className="h-11"
                  title={PRODUCT_SECTION_LABELS[section]}
                  disabled={create.isPending}
                  onClick={() => chooseSort(section)}
                >
                  {create.isPending && create.variables?.section === section && <Loader2 className="animate-spin" aria-hidden />}
                  {(() => {
                    const existing = sortOf(section);
                    return existing && shownIds.has(existing.id) ? <Check className="text-success-ink" aria-label="Qo'shilgan" /> : null;
                  })()}
                  {SORT_BUTTON_LABELS[section]}
                </Button>
              ))}
            </div>
          </div>
          ) : (
            <>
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
                  chooseMarka(filtered[0]);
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
                onClick={() => chooseMarka(p)}
                onKeyDown={(e) => handleOptionKey(e, p)}
                className="flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-md px-2 py-2 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
              >
                <span className="text-sm font-medium">{markaBaseName(p)}</span>
                <span className="text-xs text-muted-foreground">{productSpec(p)}</span>
              </li>
            ))}
          </ul>
          {filtered.length === 0 && (
            <p className="px-2 py-3 text-center text-sm text-muted-foreground" role="status">
              {catalog.length === 0 ? "Markalar yo'q" : 'Topilmadi'}
            </p>
          )}
            </>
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
