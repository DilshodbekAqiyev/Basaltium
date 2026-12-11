import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space, usePalette } from '@/lib/theme';

interface Props {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Removes the inner padding (lists that draw their own rows). */
  flush?: boolean;
}

/** A rounded surface; pressable when it opens something. */
export function Card({ children, onPress, style, flush = false }: Props) {
  const palette = usePalette();
  const base = [styles.card, { backgroundColor: palette.card, borderColor: palette.border }, flush ? null : styles.padded, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.75 }]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  padded: { padding: space.lg },
});
