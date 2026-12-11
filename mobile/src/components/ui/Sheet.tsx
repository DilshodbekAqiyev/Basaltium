import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '@/i18n/store';
import { radius, space, TOUCH, usePalette } from '@/lib/theme';
import { Button } from './Button';
import { AppText } from './Text';

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** A pinned action bar at the bottom (save / cancel). */
  footer?: React.ReactNode;
}

/** A full-height form sheet that slides up: the phone version of the web app's dialogs. */
export function Sheet({ visible, title, onClose, children, footer }: SheetProps) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.fill, { backgroundColor: palette.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { borderBottomColor: palette.border, paddingTop: Platform.OS === 'ios' ? space.lg : insets.top + space.sm }]}>
          <AppText variant="heading" style={styles.headerTitle} numberOfLines={1}>
            {title}
          </AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={12} style={styles.close}>
            <Ionicons name="close" size={26} color={palette.text} />
          </Pressable>
        </View>
        <ScrollView style={styles.fill} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          {children}
        </ScrollView>
        {footer ? <View style={[styles.footer, { borderTopColor: palette.border, paddingBottom: Math.max(insets.bottom, space.md) }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

export interface Option<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

interface SelectProps<T extends string | number> {
  label?: string;
  value: T | null;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
}

/** A field that opens a list of choices in a bottom sheet (the phone's answer to a dropdown). */
export function Select<T extends string | number>({ label, value, options, onChange, placeholder }: SelectProps<T>) {
  const palette = usePalette();
  const t = useT();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <View style={styles.selectWrap}>
      {label ? (
        <AppText variant="label" tone="muted" style={styles.selectLabel}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[styles.select, { backgroundColor: palette.card, borderColor: palette.border }]}
      >
        <AppText style={styles.selectText} tone={selected ? 'default' : 'muted'} numberOfLines={1}>
          {selected?.label ?? placeholder ?? '—'}
        </AppText>
        <Ionicons name="chevron-down" size={18} color={palette.muted} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel={t('common.cancel')}>
          <Pressable style={[styles.picker, { backgroundColor: palette.card }]} onPress={() => undefined}>
            {label ? (
              <AppText variant="heading" style={styles.pickerTitle}>
                {label}
              </AppText>
            ) : null}
            <FlatList
              data={options}
              keyExtractor={(o) => String(o.value)}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onChange(item.value);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [styles.option, { backgroundColor: pressed ? palette.secondary : 'transparent' }]}
                >
                  <View style={styles.fill}>
                    <AppText>{item.label}</AppText>
                    {item.hint ? (
                      <AppText variant="caption" tone="muted">
                        {item.hint}
                      </AppText>
                    ) : null}
                  </View>
                  {item.value === value ? <Ionicons name="checkmark" size={20} color={palette.primary} /> : null}
                </Pressable>
              )}
            />
            <View style={styles.pickerFooter}>
              <Button kind="ghost" label={t('common.cancel')} onPress={() => setOpen(false)} block />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingBottom: space.md, borderBottomWidth: StyleSheet.hairlineWidth, gap: space.md },
  headerTitle: { flex: 1 },
  close: { width: TOUCH - 8, height: TOUCH - 8, alignItems: 'center', justifyContent: 'center' },
  body: { padding: space.lg, gap: space.lg },
  footer: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth },
  selectWrap: { gap: 6 },
  selectLabel: { marginLeft: 2 },
  select: { minHeight: TOUCH, borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectText: { flex: 1, fontSize: 16 },
  backdrop: { flex: 1, backgroundColor: '#00000066', justifyContent: 'flex-end' },
  picker: { maxHeight: '75%', borderTopLeftRadius: radius.lg + 4, borderTopRightRadius: radius.lg + 4, paddingTop: space.lg },
  pickerTitle: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  option: { minHeight: TOUCH, paddingHorizontal: space.lg, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pickerFooter: { padding: space.md },
});
