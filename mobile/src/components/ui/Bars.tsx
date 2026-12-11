// Period and filter controls: month switcher, day switcher, segmented choice, search box.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useT } from '@/i18n/store';
import { addDaysYmd, addMonths, MONTH_NAMES, parseYmd, type YearMonth } from '@/lib/dates';
import { radius, space, TOUCH, usePalette } from '@/lib/theme';
import { AppText } from './Text';

function Arrow({ name, onPress, label, disabled }: { name: 'chevron-back' | 'chevron-forward'; onPress: () => void; label: string; disabled?: boolean }) {
  const palette = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.arrow, { backgroundColor: palette.secondary, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 }]}
    >
      <Ionicons name={name} size={22} color={palette.text} />
    </Pressable>
  );
}

/** Month switcher: ‹ Mart 2026 ›. */
export function MonthBar({ value, onChange }: { value: YearMonth; onChange: (next: YearMonth) => void }) {
  const t = useT();
  const palette = usePalette();
  return (
    <View style={[styles.bar, { backgroundColor: palette.card, borderColor: palette.border }]}>
      <Arrow name="chevron-back" label={t('monthPicker.prevMonth')} onPress={() => onChange(addMonths(value, -1))} />
      <AppText variant="heading" style={styles.barLabel}>
        {MONTH_NAMES[value.month - 1]} {value.year}
      </AppText>
      <Arrow name="chevron-forward" label={t('monthPicker.nextMonth')} onPress={() => onChange(addMonths(value, 1))} />
    </View>
  );
}

/** Day switcher for one date ('YYYY-MM-DD'): ‹ 12-mart, 2026 ›. */
export function DayBar({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const t = useT();
  const palette = usePalette();
  const { year, month, day } = parseYmd(value);
  return (
    <View style={[styles.bar, { backgroundColor: palette.card, borderColor: palette.border }]}>
      <Arrow name="chevron-back" label={t('datePicker.prevDay')} onPress={() => onChange(addDaysYmd(value, -1))} />
      <AppText variant="heading" style={styles.barLabel}>
        {t('date.long', { day, month: MONTH_NAMES[month - 1].toLowerCase(), year })}
      </AppText>
      <Arrow name="chevron-forward" label={t('datePicker.nextDay')} onPress={() => onChange(addDaysYmd(value, 1))} />
    </View>
  );
}

interface SegmentedProps<T extends string | number> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** Two to four mutually exclusive choices on one row (day/night shift, in/out ...). */
export function Segmented<T extends string | number>({ value, options, onChange }: SegmentedProps<T>) {
  const palette = usePalette();
  return (
    <View style={[styles.segmented, { backgroundColor: palette.secondary }]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, active && { backgroundColor: palette.card }]}
          >
            <AppText variant="label" tone={active ? 'default' : 'muted'} numberOfLines={1}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

interface SearchProps {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
}

export function SearchBox({ value, onChangeText, placeholder }: SearchProps) {
  const palette = usePalette();
  return (
    <View style={[styles.search, { backgroundColor: palette.card, borderColor: palette.border }]}>
      <Ionicons name="search" size={18} color={palette.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        accessibilityLabel={placeholder}
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.searchInput, { color: palette.text }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear" onPress={() => onChangeText('')} hitSlop={10}>
          <Ionicons name="close-circle" size={18} color={palette.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: 6, gap: space.sm },
  barLabel: { flex: 1, textAlign: 'center' },
  arrow: { width: TOUCH - 4, height: TOUCH - 4, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 40, borderRadius: radius.sm + 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: TOUCH - 4, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 12 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
});
