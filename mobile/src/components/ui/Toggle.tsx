import { StyleSheet, Switch, View } from 'react-native';
import { usePalette } from '@/lib/theme';
import { AppText } from './Text';

interface Props {
  label: string;
  help?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

/** A yes/no setting: label and its explanation on the left, the switch on the right. */
export function Toggle({ label, help, value, onChange, disabled = false }: Props) {
  const palette = usePalette();
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <AppText style={{ fontWeight: '500' }}>{label}</AppText>
        {help ? (
          <AppText variant="caption" tone="muted">
            {help}
          </AppText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        trackColor={{ true: palette.primary, false: palette.border }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  text: { flex: 1, gap: 2 },
});
