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
import { t as translate, useT, type MessageKey } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal } from '@/lib/format';
import type { ProductDto, ProductSection } from '@/lib/types';
import { markaBaseName, productAutoName, sortName, productM2, productM3, productTons } from './calc';

/** Messages are built when the check runs, so they follow the language chosen at that moment. */
const positive = (fieldKey: MessageKey) =>
  z
    .number({ error: () => translate('grade.err.required', { field: translate(fieldKey) }) })
    .positive({ error: () => translate('grade.err.positive', { field: translate(fieldKey) }) });

const schema = z.object({
  density: positive('grade.f.density'),
  length: positive('grade.f.length'),
  width: positive('grade.f.width'),
  thickness: positive('grade.f.thickness'),
  perPack: positive('grade.f.perPack'),
});

type NumericKey = keyof z.infer<typeof schema>;

const FIELD_KEYS: NumericKey[] = ['density', 'length', 'width', 'thickness', 'perPack'];

const SECTIONS: ProductSection[] = ['main', 'nk', 'sort2', 'sort3'];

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
  const t = useT();
  const [name, setName] = useState('');
  const [section, setSection] = useState<ProductSection>('main');
  const [numbers, setNumbers] = useState(INITIAL);
  const [errors, setErrors] = useState<Partial<Record<NumericKey, string>>>({});
  const create = useCreateItem('products');

  const parsed = schema.safeParse(
    Object.fromEntries((Object.keys(numbers) as NumericKey[]).map((k) => [k, parseDecimal(numbers[k]) ?? undefined])),
  );
  const preview = parsed.success ? { ...parsed.data, id: '', name, section, order: 0, active: true, testOnly: false } : null;
  const autoName = preview ? productAutoName(preview) : t('grade.namePlaceholder');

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
          toast.success(t(knownIds.has(product.id) ? 'grade.existed' : 'grade.created', { name: product.name }));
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
          <DialogTitle>{t('grade.title')}</DialogTitle>
          <DialogDescription>{t('grade.description')}</DialogDescription>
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
          <Field id="grade-name" label={t('grade.name')} help={t('grade.nameHelp', { name: autoName })} className="sm:col-span-2">
            <Input id="grade-name" className="h-10" value={name} placeholder={autoName} maxLength={300} onChange={(e) => setName(e.target.value)} />
          </Field>
          {FIELD_KEYS.map((key) => (
            <Field key={key} id={`grade-${key}`} label={t(`grade.${key}`)} error={errors[key]}>
              <DecimalInput
                id={`grade-${key}`}
                className="h-10"
                value={numbers[key]}
                aria-invalid={Boolean(errors[key])}
                aria-describedby={errors[key] ? `grade-${key}-error` : undefined}
                onValueChange={(v) => {
                  setNumbers((prev) => ({ ...prev, [key]: v }));
                  setErrors((prev) => ({ ...prev, [key]: undefined }));
                }}
              />
            </Field>
          ))}
          <Field id="grade-section" label={t('grade.sort')}>
            <Select value={section} onValueChange={(v) => setSection(v as ProductSection)}>
              <SelectTrigger id="grade-section" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SECTIONS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`sort.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {preview && (
            <p className="num rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
              {t('grade.preview', {
                m2: formatNumber(productM2(preview, 1), 3),
                m3: formatNumber(productM3(preview, 1), 4),
                tons: formatNumber(productTons(preview, 1), 4),
              })}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="new-grade-form" disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            {t('grade.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
