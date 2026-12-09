import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/common/DatePicker';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal, toInputString } from '@/lib/format';
import type { ProductDto, SaleDto, SaleInput, SaleMetaDto } from '@/lib/types';
import { useCreateSale, useUpdateSale } from './api';
import { LookupField } from './LookupField';
import { NewProductDialog } from './NewProductDialog';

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

/** Volume (m³) and weight (t) of a line, the same way the server and the nakladnoy count them. */
function lineFigures(product: ProductDto | undefined, packs: number | null): { m3: number; tons: number } | null {
  if (!product || packs === null) return null;
  const m3 = (product.length * product.width * product.thickness * product.perPack * packs) / 1e9;
  return { m3, tons: (m3 * product.density) / 1000 };
}

/** Mounted only while open, so its state starts fresh for every sale. */
export function SaleDialog({ onOpenChange, sale, defaultDate, meta }: Props) {
  const [date, setDate] = useState(sale?.date ?? defaultDate);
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
    if (!customer.trim()) next.customer = 'Xaridor nomini kiriting';
    const input: SaleInput['lines'] = [];
    const seen = new Set<string>();
    lines.forEach((l) => {
      const packs = parseDecimal(l.packs);
      const price = l.price.trim() === '' ? null : parseDecimal(l.price);
      if (!l.product) next[`product-${l.key}`] = 'Mahsulotni tanlang';
      else if (seen.has(l.product)) next[`product-${l.key}`] = 'Bu mahsulot ikki marta tanlangan';
      if (packs === null || !Number.isInteger(packs) || packs < 1) next[`packs-${l.key}`] = 'Butun son kiriting';
      if (l.price.trim() !== '' && price === null) next[`price-${l.key}`] = 'Son kiriting';
      seen.add(l.product);
      if (l.product && packs !== null) input.push({ product: l.product, packs, price });
    });
    setErrors(next);
    if (Object.keys(next).length > 0) return null;
    return {
      date,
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
        toast.success(sale ? 'Sotuv yangilandi' : 'Sotuv saqlandi');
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
            <DialogTitle>{sale ? `Nakladnoy ${sale.number}` : 'Yangi sotuv (nakladnoy)'}</DialogTitle>
            <DialogDescription>Sotilgan pachkalar ombordagi tayyor mahsulot qoldig'idan ayriladi. Nakladnoy raqami avtomatik beriladi.</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <section className="grid items-start gap-4 sm:grid-cols-2">
              <Field id="s-date" label="Sana">
                <DatePicker id="s-date" value={date} onChange={setDate} className="w-full" />
              </Field>
              <LookupField
                id="s-customer"
                label="Xaridor (korxona)"
                value={customer}
                onChange={setCustomer}
                options={lookups.customer}
                onMatch={setCustomerAddress}
                error={errors.customer}
              />
              <LookupField id="s-address" label="Xaridor manzili" value={customerAddress} onChange={setCustomerAddress} options={[]} className="sm:col-span-2" />
            </section>

            <section className="grid gap-3">
              <h3 className="text-sm font-medium">Mahsulotlar</h3>
              {lines.map((line, index) => {
                const product = productById.get(line.product);
                const figure = figures[index];
                return (
                  <div key={line.key} className="grid items-start gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_7rem_10rem_8.5rem]">
                    <Field id={`s-product-${line.key}`} label="Mahsulot" error={errors[`product-${line.key}`]} help={product ? `${product.perPack} dona/pachka` : undefined}>
                      <Select value={line.product} onValueChange={(v) => patchLine(line.key, { product: v })}>
                        <SelectTrigger id={`s-product-${line.key}`} className="h-11 w-full" aria-invalid={Boolean(errors[`product-${line.key}`])}>
                          <SelectValue placeholder="Tanlang" />
                        </SelectTrigger>
                        <SelectContent>
                          {meta.products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.name} · {p.perPack} dona/pachka
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field id={`s-packs-${line.key}`} label="Pachka" error={errors[`packs-${line.key}`]}>
                      <DecimalInput
                        id={`s-packs-${line.key}`}
                        className="h-11"
                        value={line.packs}
                        aria-invalid={Boolean(errors[`packs-${line.key}`])}
                        onValueChange={(v) => patchLine(line.key, { packs: v })}
                      />
                    </Field>
                    <Field id={`s-price-${line.key}`} label="Narx, so'm/m³" help="Ixtiyoriy" error={errors[`price-${line.key}`]}>
                      <DecimalInput
                        id={`s-price-${line.key}`}
                        className="h-11"
                        value={line.price}
                        aria-invalid={Boolean(errors[`price-${line.key}`])}
                        onValueChange={(v) => patchLine(line.key, { price: v })}
                      />
                    </Field>
                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-between sm:self-stretch">
                      <span className="num whitespace-nowrap text-xs text-muted-foreground">{figure ? `${formatNumber(figure.m3, 3, 3)} m³ · ${formatNumber(figure.tons, 3)} t` : '—'}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Qatorni o'chirish"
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
                  <Plus /> Mahsulot qo'shish
                </Button>
                <Button type="button" variant="ghost" onClick={() => setNewProductFor(lines[lines.length - 1]?.key ?? 0)}>
                  Ro'yxatda yo'q mahsulot
                </Button>
                <span className="num ml-auto text-sm font-medium">
                  Jami: {formatNumber(totalM3, 3, 3)} m³ · {formatNumber(totalTons, 3)} t
                </span>
              </div>
            </section>

            <section className="grid items-start gap-4 sm:grid-cols-2">
              <LookupField id="s-transport" label="Transport turi" value={transport} onChange={setTransport} options={lookups.transport} />
              <LookupField id="s-vehicle" label="Avtomashina raqami" value={vehicle} onChange={setVehicle} options={lookups.vehicle} />
              <LookupField id="s-driver" label="Haydovchi (F.I.SH.)" value={driver} onChange={setDriver} options={lookups.driver} onMatch={setDriverPhone} />
              <LookupField id="s-phone" label="Haydovchi telefoni" value={driverPhone} onChange={setDriverPhone} options={[]} />
              <LookupField id="s-guard" label="Ohrana" value={guard} onChange={setGuard} options={lookups.guard} />
              <LookupField id="s-receiver" label="Qabul qildi (oluvchi F.I.SH.)" value={receiver} onChange={setReceiver} options={lookups.receiver} />
              <LookupField id="s-keeper" label="Topshirdi (omborchi)" value={handedBy} onChange={setHandedBy} options={lookups.keeper} />
              <Field id="s-note" label="Izoh" help="Ixtiyoriy">
                <Textarea id="s-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </section>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Bekor qilish
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Saqlash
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
