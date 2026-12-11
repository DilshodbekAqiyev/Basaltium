import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, TOUCH, usePalette } from '@/lib/theme';
import { AppText } from './Text';

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger';

interface Props {
  label: string;
  onPress: () => void;
  kind?: Kind;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  /** Fills the row instead of hugging its text. */
  block?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** A 48 pt high button: big enough for a thumb with work gloves off, with a light haptic tick on iOS and Android. */
export function Button({ label, onPress, kind = 'primary', icon, loading = false, disabled = false, block = false, style }: Props) {
  const palette = usePalette();
  const inactive = disabled || loading;
  const colors = {
    primary: { bg: palette.primary, fg: palette.onPrimary, border: palette.primary },
    secondary: { bg: palette.card, fg: palette.text, border: palette.border },
    ghost: { bg: 'transparent', fg: palette.primary, border: 'transparent' },
    danger: { bg: palette.danger, fg: '#ffffff', border: palette.danger },
  }[kind];

  const handle = () => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={handle}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: colors.bg, borderColor: colors.border, opacity: inactive ? 0.5 : pressed ? 0.8 : 1 },
        block && styles.block,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.fg} />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} size={19} color={colors.fg} /> : null}
          <AppText variant="label" style={{ color: colors.fg, fontSize: 15 }} numberOfLines={1}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  block: { alignSelf: 'stretch' },
  content: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
