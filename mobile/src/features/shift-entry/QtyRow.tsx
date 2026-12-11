import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '@/components/ui';
import { isValidDecimalInput } from '@/lib/format';
import { radius, space, TOUCH, usePalette } from '@/lib/theme';

interface Props {
  name: string;
  meta?: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
  /** Opening-balance overrides may be negative. */
  allowNegative?: boolean;
  placeholder?: string;
  /** Computed figures shown to the right of the input (tons per row, per-ton consumption ...). */
  aside?: React.ReactNode;
  onRemove?: () => void;
  removeLabel?: string;
}

/** One quantity row: the name and its hint on top, a big decimal box with its unit underneath, figures on the right. */
export function QtyRow({ name, meta, unit, value, onChange, readOnly, allowNegative = false, placeholder = '0', aside, onRemove, removeLabel }: Props) {
  const palette = usePalette();
  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <AppText style={{ fontWeight: '500' }}>{name}</AppText>
          {meta ? (
            <AppText variant="caption" tone="muted">
              {meta}
            </AppText>
          ) : null}
        </View>
        {onRemove && !readOnly ? (
          <Pressable accessibilityRole="button" accessibilityLabel={removeLabel} hitSlop={10} onPress={onRemove}>
            <Ionicons name="close-circle" size={24} color={palette.muted} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.inputRow}>
        <View style={[styles.box, { backgroundColor: readOnly ? palette.secondary : palette.card, borderColor: palette.border }]}>
          <TextInput
            value={value}
            onChangeText={(v) => isValidDecimalInput(v, allowNegative) && onChange(v)}
            editable={!readOnly}
            keyboardType={allowNegative ? 'numbers-and-punctuation' : 'decimal-pad'}
            placeholder={placeholder}
            placeholderTextColor={palette.muted}
            accessibilityLabel={`${name} (${unit})`}
            selectTextOnFocus
            style={[styles.input, { color: palette.text }]}
          />
          <AppText variant="caption" tone="muted">
            {unit}
          </AppText>
        </View>
        {aside ? <View style={styles.aside}>{aside}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  box: { flex: 1, minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 14, gap: 8 },
  input: { flex: 1, fontSize: 18, fontWeight: '600', paddingVertical: 8, fontVariant: ['tabular-nums'] },
  aside: { minWidth: 96, alignItems: 'flex-end' },
});
