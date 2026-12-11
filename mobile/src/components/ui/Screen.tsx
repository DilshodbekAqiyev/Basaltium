import { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, usePalette } from '@/lib/theme';

interface Props {
  children: React.ReactNode;
  /** Pull-to-refresh handler; omit for static screens. */
  onRefresh?: () => Promise<unknown> | void;
  /** Content stays at a readable width on tablets and in landscape. */
  maxWidth?: number;
  contentStyle?: StyleProp<ViewStyle>;
  /** A bar pinned under the scrolling content (save / cancel), above the home indicator. */
  footer?: React.ReactNode;
  /** Space kept below the content for a floating action bar. */
  bottomInset?: number;
}

/** The base of every screen: safe areas, keyboard avoidance, pull to refresh, comfortable side margins. */
export function Screen({ children, onRefresh, maxWidth = 720, contentStyle, bottomInset = 0, footer }: Props) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.fill, { backgroundColor: palette.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={styles.fill}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.content, { paddingBottom: (footer ? 0 : insets.bottom) + space.xl + bottomInset }]}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.primary} colors={[palette.primary]} /> : undefined}
      >
        <View style={[styles.inner, { maxWidth }, contentStyle]}>{children}</View>
      </ScrollView>
      {footer ? <View style={[styles.footer, { backgroundColor: palette.card, borderTopColor: palette.border, paddingBottom: Math.max(insets.bottom, space.md) }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { alignItems: 'center', paddingTop: space.lg, paddingHorizontal: space.lg },
  inner: { width: "100%", gap: space.lg },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
});
