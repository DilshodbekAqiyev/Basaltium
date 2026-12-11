import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToast } from '@/lib/toast';
import { radius, usePalette } from '@/lib/theme';
import { AppText } from './ui/Text';

/** Shows the latest toast above the tab bar; mounted once in the root layout. */
export function Toaster() {
  const message = useToast();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  if (!message) return null;
  const color = message.kind === 'error' ? palette.danger : palette.success;
  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + 72 }]}>
      <View style={[styles.toast, { backgroundColor: palette.card, borderColor: color }]} accessibilityLiveRegion="polite">
        <Ionicons name={message.kind === 'error' ? 'alert-circle' : 'checkmark-circle'} size={20} color={color} />
        <AppText variant="label" style={styles.text}>
          {message.text}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 560, elevation: 6, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  text: { flexShrink: 1, fontSize: 14 },
});
