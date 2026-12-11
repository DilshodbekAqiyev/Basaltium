import { useState } from 'react';
import { StyleSheet, TextInput, View, type KeyboardTypeOptions, type StyleProp, type ViewStyle } from 'react-native';
import { radius, TOUCH, usePalette } from '@/lib/theme';
import { AppText } from './Text';

/** The handle of a text box (for `focus()`). */
export type InputHandle = React.ComponentRef<typeof TextInput>;

interface Props {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  secureTextEntry?: boolean;
  multiline?: boolean;
  editable?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  error?: string | null;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onSubmitEditing?: () => void;
  onBlur?: () => void;
  returnKeyType?: 'done' | 'next' | 'search' | 'go';
  inputRef?: React.Ref<InputHandle>;
}

/** A labelled text box with a clear focus ring; numeric fields pass `keyboardType="decimal-pad"`. */
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  secureTextEntry,
  multiline,
  editable = true,
  autoCapitalize = 'sentences',
  error,
  right,
  style,
  onSubmitEditing,
  onBlur,
  returnKeyType,
  inputRef,
}: Props) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.wrap, style]}>
      {label ? (
        <AppText variant="label" tone="muted" style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.box,
          {
            backgroundColor: editable ? palette.card : palette.secondary,
            borderColor: error ? palette.danger : focused ? palette.primary : palette.border,
            minHeight: multiline ? 96 : TOUCH,
          },
        ]}
      >
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={palette.muted}
          keyboardType={keyboardType}
          secureTextEntry={secureTextEntry}
          multiline={multiline}
          editable={editable}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          onSubmitEditing={onSubmitEditing}
          returnKeyType={returnKeyType}
          accessibilityLabel={label}
          style={[styles.input, { color: palette.text }, multiline && styles.multiline]}
        />
        {right}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" style={styles.error}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { marginLeft: 2 },
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 14 },
  input: { flex: 1, fontSize: 16, paddingVertical: 10 },
  multiline: { textAlignVertical: 'top', paddingTop: 12 },
  error: { marginLeft: 2 },
});
