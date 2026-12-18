import { View } from 'react-native';
import { DayBar, Segmented, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useBrigades } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { SHIFT_SHORT } from '@/lib/labels';
import type { Shift } from '@/lib/types';

export interface ShiftBrigadeValue {
  date: string;
  shift: Shift;
  brigade: number;
}

/** Date, shift and brigade of a shift-bound record; a brigadier can pick only the own brigade. */
export function ShiftBrigadeFields({ value, onChange }: { value: ShiftBrigadeValue; onChange: (value: ShiftBrigadeValue) => void }) {
  const t = useT();
  const { user } = useAuth();
  const { brigades } = useBrigades();
  const choices = user.role === 'brigadier' ? brigades.filter((b) => b.number === user.brigade) : brigades.filter((b) => b.active);

  return (
    <View style={{ gap: 12 }}>
      <DayBar value={value.date} onChange={(date) => onChange({ ...value, date })} />
      <Segmented
        value={value.shift}
        options={[
          { value: 'day', label: SHIFT_SHORT.day },
          { value: 'night', label: SHIFT_SHORT.night },
        ]}
        onChange={(shift) => onChange({ ...value, shift })}
      />
      <Select label={t('ops.brigade')} value={value.brigade} options={choices.map((b) => ({ value: b.number, label: b.name }))} onChange={(brigade) => onChange({ ...value, brigade })} />
    </View>
  );
}
