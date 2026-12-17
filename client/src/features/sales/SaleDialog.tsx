import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/common/DatePicker';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal, toInputString } from '@/lib/format';
import type { ProductDto, SaleDto, SaleInput, SaleMetaDto } from '@/lib/types';
import { useWarehouseStock } from '@/features/warehouse/api';
import { useCreateSale, useUpdateSale } from './api';
import { LookupField } from './LookupField';
import { NewProductDialog } from './NewProductDialog';
import { ProductCombobox } from './ProductCombobox';

type Props = {
  onOpenChange: (open: boolean) => void;
  /** null: a new sale. */
  sale: SaleDto | null;
  defaultDate: string;
  meta: SaleMetaDto;
};

interface LineForm {
  key: number;
  product: string;
  packs: string;
  price: string;
}

const EMPTY_LINE = { product: '', packs: '', price: '' };
/** A balance below this counts as nothing left (guards against decimal noise). */
const STOCK_EPSILON = 1e-6;

/** Volume (m³) and weight (t) of a line, the same way the server and the nakladnoy count them. */
function lineFigures(product: ProductDto | undefined, packs: number | null): { m3: number; tons: number } | null {
  if (!product || packs === null) return null;
  const m3 = (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
  return { m3, tons: (m3 * product.density) / 1000 };
}

/** Mounted only while open, so its state starts fresh for every sale. */
export function SaleDialog({ onOpenChange, sale, defaultDate, meta }: Props) {
  const t = useT();
  const [date, setDate] = useState(sale?.date ?? defaultDate);
  // A new nakladnoy starts with the seller of the last one, so it is written once and kept for the next ones.
  const [sellerName, setSellerName] = useState(sale?.sellerName ?? meta.seller.name);
  const [sellerAddress, setSellerAddress] = useState(sale?.sellerAddress ?? meta.seller.address);
  const [customer, setCustomer] = useState(sale?.customer ?? '');
  const [customerAddress, setCustomerAddress] = useState(sale?.customerAddress ?? '');
  const [transport, setTransport] = useState(sale?.transport ?? '');
  const [vehicle, setVehicle] = useState(sale?.vehicle ?? '');
  const [driver, setDriver] = useState(sale?.driver ?? '');
  const [driverPhone, setDriverPhone] = useState(sale?.driverPhone ?? '');
  const [guard, setGuard] = useState(sale?.guard ?? '');
  const [receiver, setReceiver] = useState(sale?.receiver ?? '');
  const [handedBy, setHandedBy] = useState(sale?.handedBy ?? meta.defaultKeeper);
  const [note, setNote] = useState(sale?.note ?? '');
  const [lines, setLines] = useState<LineForm[]>(() =>
    sale
      ? sale.lines.map((l, i) => ({ key: i, product: l.product, packs: toInputString(l.packs), price: toInputString(l.price) }))
      : [{ key: 0, ...EMPTY_LINE }],
  );
  const [nextKey, setNextKey] = useState(sale ? sale.lines.length : 1);
  const [newProductFor, setNewProductFor] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const qc = useQueryClient();
  const create = useCreateSale();
  const update = useUpdateSale();
  const pending = create.isPending || update.isPending;

  // Only grades with finished goods left in stock on the nakladnoy's date are offered; a grade whose balance is
  // 0 never shows. A grade this nakladnoy already carries (its packs are released on edit) and the one a line
  // currently holds stay selectable. Nothing shows while the stock loads; if it fails the whole list shows,
  // because the server still refuses an oversold line.
  const stock = useWarehouseStock(date);
  const inStock = new Set(stock.data?.rows.filter((r) => r.balance > STOCK_EPSILON).map((r) => r.id));
  const ownProducts = new Set(sale?.lines.map((l) => l.product));
  const sellableFor = (current: string) => {
    if (stock.isError) return meta.products;
    return meta.products.filter((p) => inStock.has(p.id) || ownProducts.has(p.id) || p.id === current);
  };

  const productById = new Map(meta.products.map((p) => [p.id, p]));
  const lookups = meta.lookups;
  const figures = lines.map((l) => lineFigures(productById.get(l.product), parseDecimal(l.packs)));
  const totalM3 = figures.reduce((acc, f) => acc + (f?.m3 ?? 0), 0);
  const totalTons = figures.reduce((acc, f) => acc + (f?.tons ?? 0), 0);

  const patchLine = (key: number, patch: Partial<LineForm>) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addLine = () => {
    setLines((prev) => [...prev, { key: nextKey, ...EMPTY_LINE }]);
    setNextKey((k) => k + 1);
  };

  const validate = (): SaleInput | null => {
    const next: Record<string, string> = {};
    if (!customer.trim()) next.customer = t('sale.dlg.errCustomer');
    const input: SaleInput['lines'] = [];
    const seen = new Set<string>();
    lines.forEach((l) => {
      const packs = parseDecimal(l.packs);
      const price = l.price.trim() === '' ? null : parseDecimal(l.price);
      if (!l.product) next[`product-${l.key}`] = t('sale.dlg.errProduct');
      else if (seen.has(l.product)) next[`product-${l.key}`] = t('sale.dlg.errDuplicate');
      if (packs === null || !Number.isInteger(packs) || packs < 1) next[`packs-${l.key}`] = t('field.err.int');
      if (l.price.trim() !== '' && price === null) next[`price-${l.key}`] = t('field.err.number');
      seen.add(l.product);
      if (l.product && packs !== null) input.push({ product: l.product, packs, price });
    });
    setErrors(next);
    if (Object.keys(next).length > 0) return null;
    return {
      date,
      sellerName: sellerName.trim(),
      sellerAddress: sellerAddress.trim(),
      customer: customer.trim(),
      customerAddress: customerAddress.trim(),
      transport: transport.trim(),
      vehicle: vehicle.trim(),
      driver: driver.trim(),
      driverPhone: driverPhone.trim(),
      guard: guard.trim(),
      receiver: receiver.trim(),
      handedBy: handedBy.trim(),
      note: note.trim(),
      lines: input,
    };
  };

  const submit = () => {
    const input = validate();
    if (!input) return;
    const options = {
      onSuccess: () => {
        toast.success(sale ? t('sale.dlg.updated') : t('sale.dlg.saved'));
        onOpenChange(false);
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (sale) update.mutate({ id: sale.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{sale ? t('sale.dlg.titleEdit', { number: sale.number }) : t('sale.dlg.titleNew')}</DialogTitle>
            <DialogDescription>{t('sale.dlg.description')}</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {/* Date on its own row, then the seller on the left and the buyer on the right, each name above its address. */}
            <section className="grid items-start gap-4 sm:grid-cols-2">
              <Field id="s-date" label={t('col.date')} className="sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
                <DatePicker id="s-date" value={date} onChange={setDate} className="w-full" />
              </Field>
              <LookupField
                id="s-seller"
                label={t('sale.dlg.seller')}
                value={sellerName}
                onChange={setSellerName}
                options={lookups.seller}
                onMatch={setSellerAddress}
              />
              <LookupField
                id="s-customer"
                label={t('sale.dlg.customer')}
                value={customer}
                onChange={setCustomer}
                options={lookups.customer}
                onMatch={setCustomerAddress}
                error={errors.customer}
              />
              <LookupField id="s-seller-address" label={t('sale.dlg.sellerAddress')} value={sellerAddress} onChange={setSellerAddress} options={[]} />
              <LookupField id="s-address" label={t('sale.dlg.address')} value={customerAddress} onChange={setCustomerAddress} options={[]} />
            </section>

            <section className="grid gap-3">
              <h3 className="text-sm font-medium">{t('sale.dlg.products')}</h3>
              {lines.map((line, index) => {
                const figure = figures[index];
                return (
                  <div key={line.key} className="grid items-start gap-4 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_7.5rem_10rem_8.5rem]">
                    <Field id={`s-product-${line.key}`} label={t('col.product')} className="min-w-0" error={errors[`product-${line.key}`]}>
                      <ProductCombobox
                        id={`s-product-${line.key}`}
                        value={line.product}
                        products={sellableFor(line.product)}
                        onChange={(id) => patchLine(line.key, { product: id })}
                        invalid={Boolean(errors[`product-${line.key}`])}
                      />
                    </Field>
                    <Field id={`s-packs-${line.key}`} label={t('col.packs')} error={errors[`packs-${line.key}`]}>
                      <DecimalInput
                        id={`s-packs-${line.key}`}
                        className="h-11"
                        value={line.packs}
                        aria-invalid={Boolean(errors[`packs-${line.key}`])}
                        onValueChange={(v) => patchLine(line.key, { packs: v })}
                      />
                    </Field>
                    <Field id={`s-price-${line.key}`} label={t('sale.dlg.price')} help={t('col.optional')} error={errors[`price-${line.key}`]}>
                      <DecimalInput
                        id={`s-price-${line.key}`}
                        className="h-11"
                        value={line.price}
                        aria-invalid={Boolean(errors[`price-${line.key}`])}
                        onValueChange={(v) => patchLine(line.key, { price: v })}
                      />
                    </Field>
                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-between sm:self-stretch">
                      <span className="num whitespace-nowrap text-xs text-muted-foreground">{figure ? t('sale.dlg.lineFigures', { m3: formatNumber(figure.m3, 3, 3), tons: formatNumber(figure.tons, 3) }) : '—'}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t('sale.dlg.removeLine')}
                        disabled={lines.length === 1}
                        onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" disabled={lines.length >= meta.maxLines} onClick={addLine}>
                  <Plus /> {t('sale.dlg.addProduct')}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setNewProductFor(lines[lines.length - 1]?.key ?? 0)}>
                  {t('sale.dlg.notListed')}
                </Button>
                <span className="num ml-auto text-sm font-medium">
                  {t('sale.dlg.total', { m3: formatNumber(totalM3, 3, 3), tons: formatNumber(totalTons, 3) })}
                </span>
              </div>
            </section>

            <section className="grid items-start gap-4 sm:grid-cols-2">
              <LookupField id="s-transport" label={t('sale.dlg.transport')} value={transport} onChange={setTransport} options={lookups.transport} />
              <LookupField id="s-vehicle" label={t('sale.dlg.vehicle')} value={vehicle} onChange={setVehicle} options={lookups.vehicle} />
              <LookupField id="s-driver" label={t('sale.dlg.driver')} value={driver} onChange={setDriver} options={lookups.driver} onMatch={setDriverPhone} />
              <LookupField id="s-phone" label={t('sale.dlg.phone')} value={driverPhone} onChange={setDriverPhone} options={[]} />
              <LookupField id="s-guard" label={t('sale.dlg.guard')} value={guard} onChange={setGuard} options={lookups.guard} />
              <LookupField id="s-receiver" label={t('sale.dlg.receiver')} value={receiver} onChange={setReceiver} options={lookups.receiver} />
              <LookupField id="s-keeper" label={t('sale.dlg.keeper')} value={handedBy} onChange={setHandedBy} options={lookups.keeper} />
              <Field id="s-note" label={t('col.note')} help={t('col.optional')}>
                <Textarea id="s-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </section>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                {t('save.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {newProductFor !== null && (
        <NewProductDialog
          onOpenChange={(open) => !open && setNewProductFor(null)}
          onCreated={(product) => {
            void qc.invalidateQueries({ queryKey: ['sales', 'meta'] });
            const target = lines.find((l) => l.key === newProductFor && l.product === '') ?? lines.find((l) => l.product === '');
            if (target) patchLine(target.key, { product: product.id });
          }}
        />
      )}
    </>
  );
}
