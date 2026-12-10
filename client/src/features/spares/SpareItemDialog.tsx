import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useT } from '@/i18n/store';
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
  const t = useT();
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState(item?.unit ?? 'dona');
  const [active, setActive] = useState(item?.active ?? true);
  const [errors, setErrors] = useState<{ name?: string; unit?: string }>({});
  const create = useCreateSpareItem();
  const update = useUpdateSpareItem();
  const pending = create.isPending || update.isPending;

  const submit = () => {
    const next = {
      name: name.trim() ? undefined : t('spare.item.errName'),
      unit: unit.trim() ? undefined : t('spare.item.errUnit'),
    };
    setErrors(next);
    if (next.name || next.unit) return;
    const input = { name: name.trim(), unit: unit.trim(), active };
    const options = {
      onSuccess: () => {
        toast.success(item ? t('spare.item.saved') : t('spare.item.added', { name: input.name }));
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
          <DialogTitle>{item ? t('spare.item.edit') : t('spare.item.new')}</DialogTitle>
          <DialogDescription>{t('spare.item.description')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Field id="spare-name" label={t('spare.item.name')} error={errors.name}>
            <Input id="spare-name" className="h-11" value={name} maxLength={120} aria-invalid={Boolean(errors.name)} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="spare-unit" label={t('spare.item.unit')} error={errors.unit}>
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
                {t('spare.item.active')}
              </label>
              <Switch id="spare-active" checked={active} onCheckedChange={setActive} />
            </div>
          )}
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
