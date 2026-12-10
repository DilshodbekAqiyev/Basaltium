import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCreateItem } from '@/features/catalog/api';
import { useT, type MessageKey } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { parseDecimal } from '@/lib/format';
import type { ProductDto } from '@/lib/types';

type Props = {
  onOpenChange: (open: boolean) => void;
  onCreated: (product: ProductDto) => void;
};

type FieldKey = 'length' | 'width' | 'thickness' | 'density' | 'perPack';

const FIELDS: { key: FieldKey; label: MessageKey; integer?: boolean }[] = [
  { key: 'length', label: 'sale.np.length', integer: true },
  { key: 'width', label: 'sale.np.width', integer: true },
  { key: 'thickness', label: 'sale.np.thickness', integer: true },
  { key: 'density', label: 'sale.np.density' },
  { key: 'perPack', label: 'sale.np.perPack', integer: true },
];

/** Adds a grade that is missing from the sale form's list; the name is built from the size and density by the server. */
export function NewProductDialog({ onOpenChange, onCreated }: Props) {
  const t = useT();
  const [values, setValues] = useState<Record<FieldKey, string>>({ length: '1200', width: '600', thickness: '', density: '', perPack: '' });
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const create = useCreateItem('products');

  const submit = () => {
    const next: Partial<Record<FieldKey, string>> = {};
    const parsed = {} as Record<FieldKey, number>;
    for (const { key, integer } of FIELDS) {
      const value = parseDecimal(values[key]);
      if (value === null || value <= 0 || (integer && !Number.isInteger(value))) next[key] = integer ? t('field.err.int') : t('field.err.number');
      else parsed[key] = value;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    create.mutate(parsed, {
      onSuccess: (product) => {
        toast.success(t('sale.np.added', { name: product.name }));
        onCreated(product);
        onOpenChange(false);
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('sale.np.title')}</DialogTitle>
          <DialogDescription>{t('sale.np.description')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map(({ key, label }) => (
              <Field key={key} id={`np-${key}`} label={t(label)} error={errors[key]}>
                <DecimalInput
                  id={`np-${key}`}
                  className="h-11"
                  value={values[key]}
                  aria-invalid={Boolean(errors[key])}
                  onValueChange={(v) => setValues((prev) => ({ ...prev, [key]: v }))}
                />
              </Field>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" />}
              {t('sale.np.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
