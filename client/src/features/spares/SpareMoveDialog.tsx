import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DatePicker } from '@/components/common/DatePicker';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { todayYmd } from '@/lib/dates';
import { formatNumber, parseDecimal, toInputString } from '@/lib/format';
import type { SpareItemDto, SpareMoveDto, SpareMoveKind } from '@/lib/types';
import { useCreateSpareMove, useUpdateSpareMove } from './api';

type Props = {
  items: SpareItemDto[];
  /** The record being edited; null adds a new one of `kind`. */
  move: SpareMoveDto | null;
  kind: SpareMoveKind;
  onOpenChange: (open: boolean) => void;
};

/** One receipt (kirim) or issue (chiqim) of an item. An issue cannot exceed what is in stock: the server refuses it. */
export function SpareMoveDialog({ items, move, kind, onOpenChange }: Props) {
  const t = useT();
  const [itemId, setItemId] = useState(move?.item ?? '');
  const [date, setDate] = useState(move?.date ?? todayYmd());
  const [qty, setQty] = useState(move ? toInputString(move.qty) : '');
  const [party, setParty] = useState(move?.party ?? '');
  const [note, setNote] = useState(move?.note ?? '');
  const [errors, setErrors] = useState<{ item?: string; qty?: string }>({});
  const create = useCreateSpareMove();
  const update = useUpdateSpareMove();
  const pending = create.isPending || update.isPending;
  const current = move?.kind ?? kind;
  const isIn = current === 'in';
  const item = items.find((i) => i.id === itemId);

  const submit = () => {
    const amount = parseDecimal(qty);
    const next = {
      item: itemId ? undefined : t('spare.mv.errItem'),
      qty: amount !== null && amount > 0 ? undefined : t('spare.mv.errQty'),
    };
    setErrors(next);
    if (next.item || next.qty || amount === null) return;
    const input = { item: itemId, date, kind: current, qty: amount, party: party.trim(), note: note.trim() };
    const options = {
      onSuccess: () => {
        toast.success(t('spare.mv.saved'));
        onOpenChange(false);
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (move) update.mutate({ id: move.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isIn ? t('spare.in') : t('spare.out')}</DialogTitle>
          <DialogDescription>{isIn ? t('spare.mv.descriptionIn') : t('spare.mv.descriptionOut')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field
            id="move-item"
            label={t('spare.col.item')}
            error={errors.item}
            help={item ? t('spare.mv.inStock', { qty: formatNumber(item.balance, 3), unit: item.unit }) : undefined}
          >
            <Select value={itemId} onValueChange={setItemId} disabled={Boolean(move)}>
              <SelectTrigger id="move-item" className="h-11 w-full" aria-invalid={Boolean(errors.item)}>
                <SelectValue placeholder={t('act.choose')} />
              </SelectTrigger>
              <SelectContent>
                {items
                  .filter((i) => i.active || i.id === itemId)
                  .map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="move-date" label={t('col.date')}>
              <DatePicker id="move-date" value={date} onChange={setDate} />
            </Field>
            <Field id="move-qty" label={item ? t('spare.mv.qtyUnit', { unit: item.unit }) : t('spare.col.qty')} error={errors.qty}>
              <DecimalInput id="move-qty" className="h-11" value={qty} aria-invalid={Boolean(errors.qty)} onValueChange={setQty} />
            </Field>
          </div>
          <Field id="move-party" label={isIn ? t('spare.mv.from') : t('spare.mv.to')}>
            <Input id="move-party" className="h-11" value={party} maxLength={160} onChange={(e) => setParty(e.target.value)} />
          </Field>
          <Field id="move-note" label={t('col.note')}>
            <Input id="move-note" className="h-11" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </Field>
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
  );
}
