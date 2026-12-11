import { Text, type TextProps, type TextStyle } from 'react-native';
import { usePalette, type Palette } from '@/lib/theme';

type Variant = 'title' | 'heading' | 'body' | 'label' | 'caption' | 'number';
type Tone = 'default' | 'muted' | 'primary' | 'danger' | 'success' | 'warning';

const VARIANTS: Record<Variant, TextStyle> = {
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, fontWeight: '400', lineHeight: 21 },
  label: { fontSize: 13, fontWeight: '600' },
  caption: { fontSize: 12, fontWeight: '400' },
  number: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
};

function toneColor(tone: Tone, palette: Palette): string {
  switch (tone) {
    case 'muted':
      return palette.muted;
    case 'primary':
      return palette.primary;
    case 'danger':
      return palette.danger;
    case 'success':
      return palette.success;
    case 'warning':
      return palette.warning;
    default:
      return palette.text;
  }
}

interface Props extends TextProps {
  variant?: Variant;
  tone?: Tone;
}

/** The app's one text component: size and colour come from the theme, so every screen reads the same on every phone. */
export function AppText({ variant = 'body', tone = 'default', style, ...rest }: Props) {
  const palette = usePalette();
  return <Text {...rest} style={[VARIANTS[variant], { color: toneColor(tone, palette) }, style]} />;
}
