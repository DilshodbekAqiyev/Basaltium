// Colours of the web app's amber theme, light and dark, and the spacing used by every screen.
import { useColorScheme } from 'react-native';

export interface Palette {
  background: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  secondary: string;
  accent: string;
  danger: string;
  success: string;
  warning: string;
}

const light: Palette = {
  background: '#f6f7f9',
  card: '#ffffff',
  text: '#1b1e24',
  muted: '#6b7280',
  border: '#e4e6eb',
  primary: '#e0912b',
  onPrimary: '#2a1b05',
  secondary: '#eceef2',
  accent: '#fbefd9',
  danger: '#d4382c',
  success: '#2e9e5b',
  warning: '#c27b0e',
};

const dark: Palette = {
  background: '#16181d',
  card: '#1f2229',
  text: '#f2f3f5',
  muted: '#a3a9b5',
  border: '#2c3039',
  primary: '#f0a63a',
  onPrimary: '#2a1b05',
  secondary: '#2a2e37',
  accent: '#3a2e1a',
  danger: '#f0685b',
  success: '#4cc07f',
  warning: '#e8a23a',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
/** Smallest comfortable touch target. */
export const TOUCH = 48;

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export function useIsDark(): boolean {
  return useColorScheme() === 'dark';
}
