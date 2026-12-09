import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCreateItem } from '@/features/catalog/api';
import { errorMessage } from '@/lib/api';
import { parseDecimal } from '@/lib/format';
import type { ProductDto } from '@/lib/types';

type Props = {
  onOpenChange: (open: boolean) => void;
  onCreated: (product: ProductDto) => void;
};

type FieldKey = 'length' | 'width' | 'thickness' | 'density' | 'perPack';

const FIELDS: { key: FieldKey; label: string; integer?: boolean }[] = [
  { key: 'length', label: 'Uzunlik, mm', integer: true },
  { key: 'width', label: 'Kenglik, mm', integer: true },
  { key: 'thickness', label: 'Qalinlik, mm', integer: true },
  { key: 'density', label: "Zichlik, kg/m³" },
  { key: 'perPack', label: 'Pachkada dona', integer: true },
];

/** Adds a grade that is missing from the sale form's list; the name is built from the size and density by the server. */
export function NewProductDialog({ onOpenChange, onCreated }: Props) {
  const [values, setValues] = useState<Record<FieldKey, string>>({ length: '1200', width: '600', thickness: '', density: '', perPack: '' });
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const create = useCreateItem('products');

  const submit = () => {
    const next: Partial<Record<FieldKey, string>> = {};
    const parsed = {} as Record<FieldKey, number>;
    for (const { key, integer } of FIELDS) {
      const value = parseDecimal(values[key]);
      if (value === null || value <= 0 || (integer && !Number.isInteger(value))) next[key] = integer ? 'Butun son kiriting' : 'Son kiriting';
      else parsed[key] = value;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    create.mutate(parsed, {
      onSuccess: (product) => {
        toast.success(`${product.name} qo'shildi`);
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
          <DialogTitle>Yangi mahsulot</DialogTitle>
          <DialogDescription>Ro'yxatda yo'q markani qo'shing. Nomi o'lcham va zichlikdan o'zi hosil bo'ladi.</DialogDescription>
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
              <Field key={key} id={`np-${key}`} label={label} error={errors[key]}>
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
              Bekor qilish
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" />}
              Qo'shish
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
