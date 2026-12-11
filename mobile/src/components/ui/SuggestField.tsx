import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { radius, usePalette } from '@/lib/theme';
import { Field } from './Field';
import { AppText } from './Text';

export interface Suggestion {
  value: string;
  extra: string;
}

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Values remembered from earlier entries; a picked value may carry an extra (an address, a phone). */
  options: readonly Suggestion[];
  /** Called when the text equals a remembered value, so its extra can fill a neighbouring field. */
  onMatch?: (extra: string) => void;
  error?: string | null;
}

/** A text box with the earlier values as tap-to-fill chips: pick one, or just type a new one (it is remembered on save). */
export function SuggestField({ label, value, onChange, options, onMatch, error }: Props) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  const typed = options.some((o) => o.value === value) ? '' : value.trim().toLowerCase();
  const shown = options.filter((o) => typed === '' || o.value.toLowerCase().includes(typed)).slice(0, 12);

  const change = (next: string) => {
    onChange(next);
    const match = options.find((o) => o.value === next);
    if (match?.extra) onMatch?.(match.extra);
  };

  return (
    <View style={styles.wrap} onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)}>
      <Field label={label} value={value} onChangeText={change} error={error} />
      {focused && shown.length > 0 ? (
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {shown.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              onPress={() => change(option.value)}
              style={[styles.chip, { backgroundColor: palette.accent, borderColor: palette.border }]}
            >
              <AppText variant="label" numberOfLines={1} style={styles.chipText}>
                {option.value}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  chips: { gap: 8, paddingRight: 8 },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, maxWidth: 260 },
  chipText: { fontSize: 14 },
});
