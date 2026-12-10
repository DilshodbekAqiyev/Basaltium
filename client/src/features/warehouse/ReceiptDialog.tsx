import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/common/DatePicker';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal, toInputString } from '@/lib/format';
import type { RawMaterialDto, ReceiptDto, ReceiptInput } from '@/lib/types';
import { RawMaterialSelect } from './RawMaterialSelect';
import { useCreateReceipt, useUpdateReceipt } from './receiptsApi';

type Props = {
  onOpenChange: (open: boolean) => void;
  /** null: a new receipt. */
  receipt: ReceiptDto | null;
  defaultDate: string;
  raws: RawMaterialDto[];
  suppliers: string[];
};

const SUPPLIER_LIST_ID = 'receipt-suppliers';

/** Mounted only while open, so its state starts fresh for every receipt. */
export function ReceiptDialog({ onOpenChange, receipt, defaultDate, raws, suppliers }: Props) {
  const t = useT();
  const [date, setDate] = useState(receipt?.date ?? defaultDate);
  const [item, setItem] = useState(receipt?.item ?? '');
  const [invoice, setInvoice] = useState(receipt ? toInputString(receipt.invoiceQty) : '');
  const [accepted, setAccepted] = useState(receipt ? toInputString(receipt.acceptedQty) : '');
  // Until the accepted quantity is typed by hand it follows the delivery note (they usually match).
  const [acceptedTouched, setAcceptedTouched] = useState(receipt !== null);
  const [supplier, setSupplier] = useState(receipt?.supplier ?? '');
  const [wagons, setWagons] = useState(receipt?.wagons != null ? String(receipt.wagons) : '');
  const [note, setNote] = useState(receipt?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateReceipt();
  const update = useUpdateReceipt();
  const pending = create.isPending || update.isPending;

  const unit = raws.find((r) => r.id === item)?.unit ?? '';
  const invoiceValue = parseDecimal(invoice);
  const acceptedValue = acceptedTouched ? parseDecimal(accepted) : invoiceValue;
  const diff = invoiceValue !== null && acceptedValue !== null ? acceptedValue - invoiceValue : null;

  const handleInvoice = (value: string) => {
    setInvoice(value);
    if (!acceptedTouched) setAccepted(value);
  };

  const validate = (): ReceiptInput | null => {
    const next: Record<string, string> = {};
    if (!item) next.item = t('wh.rc.pickItem');
    if (invoiceValue === null) next.invoice = t('wh.rc.errQty');
    if (acceptedValue === null) next.accepted = t('wh.rc.errQty');
    if (!supplier.trim()) next.supplier = t('wh.rc.errSupplier');
    const wagonCount = wagons.trim() === '' ? null : Number(wagons);
    if (wagonCount !== null && (!Number.isInteger(wagonCount) || wagonCount < 0)) next.wagons = t('field.err.int');
    setErrors(next);
    if (Object.keys(next).length > 0 || invoiceValue === null || acceptedValue === null) return null;
    return { date, item, invoiceQty: invoiceValue, acceptedQty: acceptedValue, supplier: supplier.trim(), wagons: wagonCount, note: note.trim() };
  };

  const submit = (keepOpen: boolean) => {
    const input = validate();
    if (!input) return;
    const options = {
      onSuccess: () => {
        toast.success(receipt ? t('wh.rc.updated') : t('wh.rc.saved'));
        if (!keepOpen) return onOpenChange(false);
        // Next delivery of the same day, material and supplier: only the quantities start over.
        setInvoice('');
        setAccepted('');
        setAcceptedTouched(false);
        setWagons('');
        setNote('');
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (receipt) update.mutate({ id: receipt.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{receipt ? t('wh.rc.edit') : t('wh.rc.new')}</DialogTitle>
          <DialogDescription>{t('wh.rc.description')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit(false);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="r-date" label={t('col.date')}>
              <DatePicker id="r-date" value={date} onChange={setDate} className="w-full" />
            </Field>
            <Field id="r-item" label={t('wh.rc.item')} error={errors.item}>
              <RawMaterialSelect id="r-item" value={item} onValueChange={setItem} raws={raws} invalid={Boolean(errors.item)} />
            </Field>
          </div>
          <Field id="r-supplier" label={t('wh.rc.supplier')} error={errors.supplier}>
            <Input
              id="r-supplier"
              className="h-11"
              list={SUPPLIER_LIST_ID}
              autoComplete="off"
              value={supplier}
              aria-invalid={Boolean(errors.supplier)}
              onChange={(e) => setSupplier(e.target.value)}
            />
            <datalist id={SUPPLIER_LIST_ID}>
              {suppliers.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="r-invoice" label={`${t('wh.rc.invoiceQty')}${unit ? `, ${unit}` : ''}`} error={errors.invoice}>
              <DecimalInput id="r-invoice" className="h-11" value={invoice} aria-invalid={Boolean(errors.invoice)} onValueChange={handleInvoice} />
            </Field>
            <Field id="r-accepted" label={`${t('wh.rc.acceptedQty')}${unit ? `, ${unit}` : ''}`} error={errors.accepted}>
              <DecimalInput
                id="r-accepted"
                className="h-11"
                value={accepted}
                aria-invalid={Boolean(errors.accepted)}
                onValueChange={(v) => {
                  setAccepted(v);
                  setAcceptedTouched(true);
                }}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="r-wagons" label={t('wh.rc.wagons')} help={t('wh.rc.wagonsHelp')} error={errors.wagons}>
              <DecimalInput id="r-wagons" className="h-11" value={wagons} aria-invalid={Boolean(errors.wagons)} onValueChange={setWagons} />
            </Field>
            <div className="grid content-end gap-1.5 pb-2 text-sm">
              <span className="text-muted-foreground">{t('wh.rc.diff')}</span>
              <span className={`num font-medium ${diff !== null && diff < 0 ? 'text-destructive' : ''}`}>
                {diff === null ? '—' : `${diff > 0 ? '+' : ''}${formatNumber(diff, 2)} ${unit}`}
              </span>
            </div>
          </div>
          <Field id="r-note" label={t('col.note')} help={t('col.optional')} error={errors.note}>
            <Textarea id="r-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            {!receipt && (
              <Button type="button" variant="secondary" disabled={pending} onClick={() => submit(true)}>
                {t('wh.rc.saveAndMore')}
              </Button>
            )}
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {t('save.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
