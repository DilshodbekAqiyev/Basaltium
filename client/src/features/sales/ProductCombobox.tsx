import { ChevronsUpDown, Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useT } from '@/i18n/store';
import type { ProductDto } from '@/lib/types';
import { includesText, toNeedle } from '@/lib/search';
import { cn } from '@/lib/utils';

type Props = {
  id: string;
  value: string;
  products: readonly ProductDto[];
  onChange: (productId: string) => void;
  invalid?: boolean;
};

/** A product picker with a search box: typing narrows the list; Enter takes the first match. */
export function ProductCombobox({ id, value, products, onChange, invalid }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const label = (p: ProductDto) => `${p.name} · ${t('wh.perPack', { count: p.perPack })}`;
  const needle = toNeedle(query);
  const shown = needle ? products.filter((p) => includesText(label(p), needle)) : products;
  const current = products.find((p) => p.id === value);

  const choose = (productId: string) => {
    onChange(productId);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} aria-invalid={invalid} className="h-11 w-full min-w-0 justify-between font-normal">
          <span className={cn('truncate', !current && 'text-muted-foreground')}>{current ? label(current) : t('act.choose')}</span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-64 p-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (shown[0]) choose(shown[0].id);
            }}
            placeholder={t('sale.dlg.productSearch')}
            aria-label={t('sale.dlg.productSearch')}
            className="h-9 pl-8"
          />
        </div>
        <div role="listbox" className="max-h-60 overflow-y-auto" onWheel={(e) => e.stopPropagation()}>
          {shown.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">{t('sale.dlg.noProduct')}</p>}
          {shown.map((p) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={p.id === value}
              onClick={() => choose(p.id)}
              className={cn('flex w-full rounded-md px-2 py-2 text-left text-sm hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none', p.id === value && 'bg-accent/60 font-medium')}
            >
              <span className="truncate">{label(p)}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
