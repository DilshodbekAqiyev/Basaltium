import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { usePalette } from '@/lib/theme';
import { Button } from './Button';
import { AppText } from './Text';

export function Loading() {
  const palette = usePalette();
  const t = useT();
  return (
    <View style={[styles.center, styles.loading]} accessibilityLabel={t('common.loading')}>
      <ActivityIndicator size="large" color={palette.primary} />
    </View>
  );
}

export function EmptyState({ icon = 'file-tray-outline', title, hint }: { icon?: keyof typeof Ionicons.glyphMap; title: string; hint?: string }) {
  const palette = usePalette();
  return (
    <View style={styles.center}>
      <Ionicons name={icon} size={40} color={palette.muted} />
      <AppText variant="heading" style={styles.text}>
        {title}
      </AppText>
      {hint ? (
        <AppText tone="muted" style={styles.text}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/** A failed load: the server's own message (in the current language) and a retry button. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const t = useT();
  const palette = usePalette();
  return (
    <View style={styles.center}>
      <Ionicons name="alert-circle-outline" size={40} color={palette.danger} />
      <AppText variant="heading" style={styles.text}>
        {t('state.loadFailed')}
      </AppText>
      <AppText tone="muted" style={styles.text}>
        {errorMessage(error)}
      </AppText>
      {onRetry ? <Button kind="secondary" label={t('common.retry')} icon="refresh" onPress={onRetry} /> : null}
    </View>
  );
}

/** A one-line failure or note inside a form. */
export function Notice({ tone = 'danger', children }: { tone?: 'danger' | 'success' | 'warning'; children: string }) {
  const palette = usePalette();
  const color = { danger: palette.danger, success: palette.success, warning: palette.warning }[tone];
  return (
    <View style={[styles.notice, { borderColor: color, backgroundColor: palette.card }]}>
      <AppText variant="label" style={{ color }}>
        {children}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  // Fills the screen so the spinner sits in the middle; inside a scrolling screen the minimum height does the same.
  loading: { flex: 1, minHeight: 360 },
  text: { textAlign: 'center' },
  notice: { borderWidth: 1, borderRadius: 10, padding: 12 },
});
