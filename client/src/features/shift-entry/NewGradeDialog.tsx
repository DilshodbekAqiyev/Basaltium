import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { DecimalInput } from '@/components/common/DecimalInput';
import { Field } from '@/components/common/Field';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useCreateItem } from '@/features/catalog/api';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal } from '@/lib/format';
import type { ProductDto, ProductSection } from '@/lib/types';
import { markaBaseName, productAutoName, sortName, productM2, productM3, productTons } from './calc';

const positive = (label: string) => z.number({ error: `${label}ni kiriting` }).positive(`${label} 0 dan katta bo'lsin`);

const schema = z.object({
  density: positive('Zichlik'),
  length: positive("Bo'yi"),
  width: positive('Eni'),
  thickness: positive('Qalinligi'),
  perPack: positive('Pachkadagi dona'),
});

type NumericKey = keyof z.infer<typeof schema>;

const FIELDS: { key: NumericKey; label: string }[] = [
  { key: 'density', label: 'Zichlik, kg/m³' },
  { key: 'length', label: "Bo'yi, mm" },
  { key: 'width', label: 'Eni, mm' },
  { key: 'thickness', label: 'Qalinligi, mm' },
  { key: 'perPack', label: 'Pachkadagi dona' },
];

const SECTION_OPTIONS: { value: ProductSection; label: string }[] = [
  { value: 'main', label: 'Asosiy' },
  { value: 'nk', label: 'НК' },
  { value: 'sort2', label: '2-sort' },
  { value: 'sort3', label: '3-sort' },
];

const INITIAL: Record<NumericKey, string> = { density: '', length: '1200', width: '600', thickness: '50', perPack: '' };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ids already in the catalog: the server answers a duplicate grade with the existing one. */
  knownIds: ReadonlySet<string>;
  onCreated: (product: ProductDto) => void;
};

/** Adds a grade ("marka") to the shared catalog; open to brigadiers while they fill a shift. */
export function NewGradeDialog({ open, onOpenChange, knownIds, onCreated }: Props) {
  const [name, setName] = useState('');
  const [section, setSection] = useState<ProductSection>('main');
  const [numbers, setNumbers] = useState(INITIAL);
  const [errors, setErrors] = useState<Partial<Record<NumericKey, string>>>({});
  const create = useCreateItem('products');

  const parsed = schema.safeParse(
    Object.fromEntries((Object.keys(numbers) as NumericKey[]).map((k) => [k, parseDecimal(numbers[k]) ?? undefined])),
  );
  const preview = parsed.success ? { ...parsed.data, id: '', name, section, order: 0, active: true, testOnly: false } : null;
  const autoName = preview ? productAutoName(preview) : 'П-zichlik (bo‘yi*eni*qalinligi)';

  const handleSubmit = () => {
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const trimmed = name.trim();
    create.mutate(
      // A typed name gets the sort suffix so its sorts stay grouped under one marka in the picker.
      { ...parsed.data, section, ...(trimmed ? { name: sortName(markaBaseName({ name: trimmed, section }), section) } : {}) },
      {
        onSuccess: (product) => {
          toast.success(
            knownIds.has(product.id) ? `${product.name} allaqachon bor edi — ro'yxatga qo'shildi` : `Yangi marka qo'shildi: ${product.name}`,
          );
          onCreated(product);
          onOpenChange(false);
        },
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Focus goes to the new row's input instead of the (unmounted) picker trigger. */}
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg" onCloseAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Yangi marka qo'shish</DialogTitle>
          <DialogDescription>Marka barcha brigadalar uchun umumiy ro'yxatga qo'shiladi.</DialogDescription>
        </DialogHeader>
        <form
          id="new-grade-form"
          noValidate
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <Field id="grade-name" label="Marka nomi (ixtiyoriy)" help={`Bo'sh qoldirilsa: ${autoName}`} className="sm:col-span-2">
            <Input id="grade-name" className="h-10" value={name} placeholder={autoName} maxLength={300} onChange={(e) => setName(e.target.value)} />
          </Field>
          {FIELDS.map((f) => (
            <Field key={f.key} id={`grade-${f.key}`} label={f.label} error={errors[f.key]}>
              <DecimalInput
                id={`grade-${f.key}`}
                className="h-10"
                value={numbers[f.key]}
                aria-invalid={Boolean(errors[f.key])}
                aria-describedby={errors[f.key] ? `grade-${f.key}-error` : undefined}
                onValueChange={(v) => {
                  setNumbers((prev) => ({ ...prev, [f.key]: v }));
                  setErrors((prev) => ({ ...prev, [f.key]: undefined }));
                }}
              />
            </Field>
          ))}
          <Field id="grade-section" label="Sort">
            <Select value={section} onValueChange={(v) => setSection(v as ProductSection)}>
              <SelectTrigger id="grade-section" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SECTION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {preview && (
            <p className="num rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
              1 pachka = {formatNumber(productM2(preview, 1), 3)} m² = {formatNumber(productM3(preview, 1), 4)} m³ ={' '}
              {formatNumber(productTons(preview, 1), 4)} tn
            </p>
          )}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Bekor qilish
          </Button>
          <Button type="submit" form="new-grade-form" disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            Qo'shish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
