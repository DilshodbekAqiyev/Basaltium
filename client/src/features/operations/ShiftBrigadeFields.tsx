import { DatePicker } from '@/components/common/DatePicker';
import { Field } from '@/components/common/Field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { SHIFT_LABELS } from '@/lib/labels';
import type { Shift } from '@/lib/types';

export interface ShiftBrigadeValue {
  date: string;
  shift: Shift;
  brigade: number;
}

type Props = {
  idPrefix: string;
  value: ShiftBrigadeValue;
  onChange: (value: ShiftBrigadeValue) => void;
};

/** Date, shift and brigade of a shift-bound record; a brigadier can pick only the own brigade. */
export function ShiftBrigadeFields({ idPrefix, value, onChange }: Props) {
  const t = useT();
  const { user } = useAuth();
  const { brigades } = useBrigades();
  const choices = user.role === 'brigadier' ? brigades.filter((b) => b.number === user.brigade) : brigades.filter((b) => b.active);

  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field id={`${idPrefix}-date`} label={t('col.date')}>
        <DatePicker id={`${idPrefix}-date`} value={value.date} onChange={(date) => onChange({ ...value, date })} />
      </Field>
      <Field id={`${idPrefix}-shift`} label={t('ops.shift')}>
        <Select value={value.shift} onValueChange={(shift) => onChange({ ...value, shift: shift as Shift })}>
          <SelectTrigger id={`${idPrefix}-shift`} className="h-11 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(['day', 'night'] as const).map((s) => (
              <SelectItem key={s} value={s}>
                {SHIFT_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field id={`${idPrefix}-brigade`} label={t('ops.brigade')}>
        <Select value={String(value.brigade)} onValueChange={(brigade) => onChange({ ...value, brigade: Number(brigade) })}>
          <SelectTrigger id={`${idPrefix}-brigade`} className="h-11 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map((b) => (
              <SelectItem key={b.number} value={String(b.number)}>
                {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
}
