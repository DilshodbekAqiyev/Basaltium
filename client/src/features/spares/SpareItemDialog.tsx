import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { errorMessage } from '@/lib/api';
import type { SpareItemDto } from '@/lib/types';
import { useCreateSpareItem, useUpdateSpareItem } from './api';

type Props = {
  /** The item being edited; null adds a new one. */
  item: SpareItemDto | null;
  onOpenChange: (open: boolean) => void;
};

const UNIT_HINTS = ['dona', 'kg', 'metr', 'litr', 'komplekt'] as const;

/** Adds or edits an item of the internal warehouse: its name and the unit it is counted in. */
export function SpareItemDialog({ item, onOpenChange }: Props) {
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState(item?.unit ?? 'dona');
  const [active, setActive] = useState(item?.active ?? true);
  const [errors, setErrors] = useState<{ name?: string; unit?: string }>({});
  const create = useCreateSpareItem();
  const update = useUpdateSpareItem();
  const pending = create.isPending || update.isPending;

  const submit = () => {
    const next = {
      name: name.trim() ? undefined : 'Nomini kiriting',
      unit: unit.trim() ? undefined : "O'lchov birligini kiriting",
    };
    setErrors(next);
    if (next.name || next.unit) return;
    const input = { name: name.trim(), unit: unit.trim(), active };
    const options = {
      onSuccess: () => {
        toast.success(item ? 'Saqlandi' : `${input.name} qo'shildi`);
        onOpenChange(false);
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (item) update.mutate({ id: item.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? 'Ehtiyot qismni tahrirlash' : 'Yangi ehtiyot qism'}</DialogTitle>
          <DialogDescription>Nomi va qaysi birlikda hisoblanishi: dona, kg, metr ...</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field id="spare-name" label="Nomi" error={errors.name}>
            <Input id="spare-name" className="h-11" value={name} maxLength={120} aria-invalid={Boolean(errors.name)} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="spare-unit" label="O'lchov birligi" error={errors.unit}>
            <Input id="spare-unit" className="h-11" value={unit} maxLength={20} aria-invalid={Boolean(errors.unit)} onChange={(e) => setUnit(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">
              {UNIT_HINTS.map((hint) => (
                <Button key={hint} type="button" size="sm" variant={unit === hint ? 'default' : 'outline'} onClick={() => setUnit(hint)}>
                  {hint}
                </Button>
              ))}
            </div>
          </Field>
          {item && (
            <div className="flex items-center justify-between rounded-lg border p-3">
              <label htmlFor="spare-active" className="text-sm">
                Ro'yxatda ko'rsatilsin
              </label>
              <Switch id="spare-active" checked={active} onCheckedChange={setActive} />
            </div>
          )}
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
  );
}
