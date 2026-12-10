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
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { parseDecimal, toInputString } from '@/lib/format';
import { DAILY_SECTION_LABELS, NORM_DISPLAY_LABELS, RAW_SECTION_LABELS } from '@/lib/labels';
import { MAX_ALLOCATION_COLUMNS, type DailySection, type NormDisplay, type RawMaterialDto, type RawMaterialInput, type RawSection } from '@/lib/types';
import { useCreateItem, useUpdateItem } from './api';
import { ToggleField } from './ToggleField';

// Built per call so the error messages follow the current language.
const makeSchema = (t: ReturnType<typeof useT>) =>
  z.object({
    name: z.string().trim().min(1, t('cat.raw.errName')),
    unit: z.string().trim().min(1, t('cat.raw.errUnit')),
  });

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: RawMaterialDto | null;
  nextOrder: number;
  allocatedCount: number;
};

const SAME_AS_SECTION = 'same';

const EMPTY: RawMaterialInput = {
  name: '',
  unit: 'кг',
  section: 'chemical',
  dailySection: null,
  order: 0,
  norm: null,
  normDisplay: 'number',
  perTonDisplay: 'number',
  trackStock: true,
  excludeFromSubtotal: false,
  allocate: false,
  hiddenInExport: false,
  active: true,
};

export function RawDialog({ open, onOpenChange, item, nextOrder, allocatedCount }: Props) {
  const t = useT();
  const [form, setForm] = useState<RawMaterialInput>(() => (item ? { ...item } : { ...EMPTY, order: nextOrder }));
  const [normText, setNormText] = useState(() => toInputString(item?.norm));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateItem('raws');
  const update = useUpdateItem('raws');
  const pending = create.isPending || update.isPending;
  const allocationFull = !item?.allocate && allocatedCount >= MAX_ALLOCATION_COLUMNS;

  const set = <K extends keyof RawMaterialInput>(key: K, value: RawMaterialInput[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = () => {
    const parsed = makeSchema(t).safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    const body: RawMaterialInput = { ...form, ...parsed.data, norm: parseDecimal(normText) };
    const options = {
      onSuccess: () => {
        toast.success(item ? t('cat.raw.updated') : t('cat.raw.added'));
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
          <DialogTitle>{item ? t('cat.raw.titleEdit') : t('cat.raw.titleNew')}</DialogTitle>
          <DialogDescription>{t('cat.raw.description')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="raw-name" label={t('cat.raw.name')} error={errors.name} className="sm:col-span-2">
            <Input id="raw-name" className="h-10" value={form.name} aria-invalid={Boolean(errors.name)} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field id="raw-unit" label={t('cat.raw.unit')} help={t('cat.raw.unitHelp')} error={errors.unit}>
            <Input id="raw-unit" className="h-10" value={form.unit} aria-invalid={Boolean(errors.unit)} onChange={(e) => set('unit', e.target.value)} />
          </Field>
          <Field id="raw-section" label={t('cat.section')} help={t('cat.raw.sectionHelp')}>
            <Select value={form.section} onValueChange={(v) => set('section', v as RawSection)}>
              <SelectTrigger id="raw-section" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(RAW_SECTION_LABELS) as RawSection[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {RAW_SECTION_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="raw-dailySection" label={t('cat.raw.dailySection')} help={t('cat.raw.dailySectionHelp')}>
            <Select value={form.dailySection ?? SAME_AS_SECTION} onValueChange={(v) => set('dailySection', v === SAME_AS_SECTION ? null : (v as DailySection))}>
              <SelectTrigger id="raw-dailySection" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SAME_AS_SECTION}>{t('cat.raw.sameAsSection')}</SelectItem>
                {(Object.keys(DAILY_SECTION_LABELS) as DailySection[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {DAILY_SECTION_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="raw-norm" label={t('cat.raw.norm')} help={t('cat.raw.normHelp')}>
            <DecimalInput id="raw-norm" className="h-10" value={normText} onValueChange={setNormText} />
          </Field>
          <Field id="raw-normDisplay" label={t('cat.raw.normDisplay')} help={t('cat.raw.normDisplayHelp')}>
            <Select value={form.normDisplay} onValueChange={(v) => set('normDisplay', v as NormDisplay)}>
              <SelectTrigger id="raw-normDisplay" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(NORM_DISPLAY_LABELS) as NormDisplay[]).map((d) => (
                  <SelectItem key={d} value={d}>
                    {NORM_DISPLAY_LABELS[d]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="raw-perTonDisplay" label={t('cat.raw.perTonDisplay')} help={t('cat.raw.perTonDisplayHelp')}>
            <Select value={form.perTonDisplay} onValueChange={(v) => set('perTonDisplay', v as NormDisplay)}>
              <SelectTrigger id="raw-perTonDisplay" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(NORM_DISPLAY_LABELS) as NormDisplay[]).map((d) => (
                  <SelectItem key={d} value={d}>
                    {NORM_DISPLAY_LABELS[d]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
            <ToggleField id="raw-trackStock" label={t('cat.raw.trackStock')} help={t('cat.raw.trackStockHelp')} checked={form.trackStock} onChange={(v) => set('trackStock', v)} />
            <ToggleField
              id="raw-allocate"
              label={t('cat.raw.allocate')}
              help={t('cat.raw.allocateHelp', { count: allocatedCount, max: MAX_ALLOCATION_COLUMNS })}
              checked={form.allocate}
              disabled={allocationFull}
              onChange={(v) => set('allocate', v)}
            />
            <ToggleField
              id="raw-exclude"
              label={t('cat.raw.exclude')}
              help={t('cat.raw.excludeHelp')}
              checked={form.excludeFromSubtotal}
              onChange={(v) => set('excludeFromSubtotal', v)}
            />
            <ToggleField id="raw-hidden" label={t('cat.raw.hidden')} help={t('cat.raw.hiddenHelp')} checked={form.hiddenInExport} onChange={(v) => set('hiddenInExport', v)} />
            <ToggleField id="raw-active" label={t('cat.active')} help={t('cat.raw.activeHelp')} checked={form.active} onChange={(v) => set('active', v)} />
          </div>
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
