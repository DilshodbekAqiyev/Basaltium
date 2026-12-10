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
import { productAutoName, productM3, productTons } from '@/features/shift-entry/calc';
import { useT, type MessageKey } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatNumber, parseDecimal, toInputString } from '@/lib/format';
import { PRODUCT_SECTION_LABELS } from '@/lib/labels';
import type { ProductDto, ProductInput, ProductSection } from '@/lib/types';
import { useCreateItem, useUpdateItem } from './api';
import { ToggleField } from './ToggleField';

type NumericKey = 'length' | 'width' | 'thickness' | 'density' | 'perPack';

const NUMERIC_KEYS: NumericKey[] = ['length', 'width', 'thickness', 'density', 'perPack'];

type Translate = ReturnType<typeof useT>;

// Built per call so the error messages follow the current language.
const makeSchema = (t: Translate) => {
  const positive = (key: NumericKey) => {
    const label = t(`cat.prod.f.${key}` as MessageKey);
    return z.number({ error: t('cat.prod.errRequired', { label }) }).positive(t('cat.prod.errPositive', { label }));
  };
  return z.object({
    // Blank = auto name (the server derives it on create; on edit it is derived here).
    name: z.string().trim().max(300),
    length: positive('length'),
    width: positive('width'),
    thickness: positive('thickness'),
    density: positive('density'),
    perPack: positive('perPack'),
  });
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: ProductDto | null;
  nextOrder: number;
};

export function ProductDialog({ open, onOpenChange, item, nextOrder }: Props) {
  const t = useT();
  const [name, setName] = useState(item?.name ?? '');
  const [section, setSection] = useState<ProductSection>(item?.section ?? 'main');
  const [active, setActive] = useState(item?.active ?? true);
  const [numbers, setNumbers] = useState<Record<NumericKey, string>>(() => ({
    length: toInputString(item?.length ?? 1200),
    width: toInputString(item?.width ?? 600),
    thickness: toInputString(item?.thickness ?? 50),
    density: toInputString(item?.density),
    perPack: toInputString(item?.perPack),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateItem('products');
  const update = useUpdateItem('products');
  const pending = create.isPending || update.isPending;

  const parsedNumbers = Object.fromEntries(
    (Object.keys(numbers) as NumericKey[]).map((k) => [k, parseDecimal(numbers[k]) ?? undefined]),
  ) as Record<NumericKey, number | undefined>;
  const preview =
    parsedNumbers.length && parsedNumbers.width && parsedNumbers.thickness && parsedNumbers.density && parsedNumbers.perPack
      ? ({ ...parsedNumbers, id: '', name, section, order: 0, active } as ProductDto)
      : null;

  const autoName = preview ? productAutoName(preview) : t('cat.prod.autoName');

  const handleSubmit = () => {
    const parsed = makeSchema(t).safeParse({ name, ...parsedNumbers });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const { name: givenName, ...dimensions } = parsed.data;
    const body: ProductInput = {
      ...dimensions,
      section,
      active,
      order: item?.order ?? nextOrder,
      // PATCH needs a name; create leaves a blank one to the server.
      ...(givenName ? { name: givenName } : item ? { name: productAutoName({ ...dimensions, section }) } : {}),
    };
    const options = {
      onSuccess: () => {
        toast.success(item ? t('cat.prod.updated') : t('cat.prod.added'));
        onOpenChange(false);
      },
      onError: (error: unknown) => toast.error(errorMessage(error)),
    };
    if (item) update.mutate({ id: item.id, patch: body }, options);
    else create.mutate(body, options);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? t('cat.prod.titleEdit') : t('cat.prod.titleNew')}</DialogTitle>
          <DialogDescription>{t('cat.prod.description')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="prod-name" label={t('cat.prod.name')} help={t('cat.prod.nameHelp', { name: autoName })} error={errors.name} className="sm:col-span-2">
            <Input id="prod-name" className="h-10" value={name} placeholder={autoName} aria-invalid={Boolean(errors.name)} onChange={(e) => setName(e.target.value)} />
          </Field>
          {NUMERIC_KEYS.map((key) => (
            <Field key={key} id={`prod-${key}`} label={t(`cat.prod.l.${key}` as MessageKey)} help={t(`cat.prod.h.${key}` as MessageKey)} error={errors[key]}>
              <DecimalInput
                id={`prod-${key}`}
                className="h-10"
                value={numbers[key]}
                aria-invalid={Boolean(errors[key])}
                onValueChange={(v) => setNumbers((prev) => ({ ...prev, [key]: v }))}
              />
            </Field>
          ))}
          <Field id="prod-section" label={t('cat.section')} help={t('cat.prod.sectionHelp')}>
            <Select value={section} onValueChange={(v) => setSection(v as ProductSection)}>
              <SelectTrigger id="prod-section" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PRODUCT_SECTION_LABELS) as ProductSection[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {PRODUCT_SECTION_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <ToggleField id="prod-active" label={t('cat.active')} help={t('cat.prod.activeHelp')} checked={active} onChange={setActive} />
          </div>
          {preview && (
            <p className="num rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
              {t('cat.prod.preview', { m3: formatNumber(productM3(preview, 1), 4), tons: formatNumber(productTons(preview, 1), 4) })}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {t('save.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
