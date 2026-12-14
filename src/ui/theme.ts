/**
 * Design tokens, and the only file allowed to contain colour literals (TRD §10.2).
 *
 * Text, icons and buttons are ink on white. Colour appears only where it tells the user something
 * about their data: blue = on its way to the server, red = failed, amber = needs a decision.
 *
 * Only the light theme exists for now. Components must still read colours through useTheme().
 */
import { DefaultTheme, type Theme as NavigationTheme } from 'expo-router';
import type { TextStyle } from 'react-native';

import type { SyncStatus } from '@/domain/inspection';

interface ColorPair {
  fg: string;
  bg: string;
}

export interface ThemeTokens {
  scheme: 'light' | 'dark';
  colors: {
    /** Behind everything. */
    bg: string;
    /** Headers, sheets, rows. */
    surface: string;
    /** Fills that set something apart: fields, placeholders, pressed rows. */
    surfaceAlt: string;
    text: string;
    textMuted: string;
    border: string;
    primary: string;
    onPrimary: string;
    danger: string;
    warning: string;
    success: string;
    info: string;
    overlay: string;
    skeleton: string;
    syncBadge: Record<SyncStatus, ColorPair>;
  };
  spacing: { xs: number; sm: number; md: number; lg: number; xl: number };
  radius: { sm: number; md: number; full: number };
  /** Text styles, without colour. Spread one into a style and add a colour token. */
  font: Record<
    'heading' | 'title' | 'body' | 'secondary' | 'label' | 'badge',
    Required<Pick<TextStyle, 'fontSize' | 'lineHeight' | 'fontWeight'>>
  >;
}

/** Smallest side of anything tappable: covers 44 pt on iOS and 48 dp on Android. */
export const TOUCH_TARGET = 48;

/**
 * How far text grows with the system font size where the height is fixed (list rows, native
 * headers). Everywhere else text grows without a limit and the layout makes room for it.
 */
export const FIXED_HEIGHT_FONT_SCALE = 1.3;

/**
 * A font for text that has a maxFontSizeMultiplier. Android applies that limit to the letters but
 * not to lineHeight, so past the limit the lines would keep growing; the font's own height doesn't.
 */
export function limitedFont({ fontSize, fontWeight }: ThemeTokens['font']['body']) {
  return { fontSize, fontWeight, includeFontPadding: false };
}

export const lightTheme: ThemeTokens = {
  scheme: 'light',
  colors: {
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceAlt: '#EEF1F4',
    text: '#141A21',
    textMuted: '#4A5561',
    border: '#D3D9DF',
    primary: '#141A21',
    onPrimary: '#FFFFFF',
    danger: '#A8180F',
    warning: '#7A4100',
    success: '#17663A',
    info: '#0B4FB3',
    overlay: 'rgba(20, 26, 33, 0.5)',
    skeleton: '#E1E6EB',
    syncBadge: {
      synced: { fg: '#4A5561', bg: '#EEF1F4' },
      pending: { fg: '#0B4FB3', bg: '#E1ECFC' },
      syncing: { fg: '#0B4FB3', bg: '#E1ECFC' },
      failed: { fg: '#A8180F', bg: '#FDE4E1' },
      conflict: { fg: '#7A4100', bg: '#FFE5B8' },
    },
  },
  spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 },
  radius: { sm: 6, md: 10, full: 999 },
  font: {
    heading: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
    title: { fontSize: 16, lineHeight: 20, fontWeight: '600' },
    body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
    secondary: { fontSize: 14, lineHeight: 18, fontWeight: '400' },
    label: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
    badge: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  },
};

export function useTheme(): ThemeTokens {
  return lightTheme;
}

/** The same tokens for expo-router, which draws the native headers and screen backgrounds. */
export function navTheme({ scheme, colors }: ThemeTokens): NavigationTheme {
  return {
    dark: scheme === 'dark',
    colors: {
      primary: colors.primary,
      background: colors.bg,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
    fonts: DefaultTheme.fonts,
  };
}
