import type { FontPairing, LayoutPreset, ThemePalette } from '../types/domain';
import { DEFAULT_COLOR_TOKENS, RADIUS_TOKENS } from './tokens';

export interface PresetConfig {
  id: LayoutPreset;
  label: string;
  description: string;
  defaultFontPairing: FontPairing;
  radius: string;
  palette: ThemePalette;
}

export const LAYOUT_PRESETS: Record<LayoutPreset, PresetConfig> = {
  classic_academic: {
    id: 'classic_academic',
    label: 'Classic Academic',
    description: 'Deep maroon on warm paper with top navigation bar and editorial serif headings.',
    defaultFontPairing: 'merriweather_source',
    radius: RADIUS_TOKENS.md,
    palette: {
      primary: DEFAULT_COLOR_TOKENS.primary,
      secondary: DEFAULT_COLOR_TOKENS.secondary,
      accent: DEFAULT_COLOR_TOKENS.accent,
      background: DEFAULT_COLOR_TOKENS.background,
      surface: DEFAULT_COLOR_TOKENS.surface,
      surfaceMuted: DEFAULT_COLOR_TOKENS.surfaceMuted,
      text: DEFAULT_COLOR_TOKENS.text,
      textMuted: DEFAULT_COLOR_TOKENS.textMuted,
      border: DEFAULT_COLOR_TOKENS.border,
    },
  },
  minimalist_light: {
    id: 'minimalist_light',
    label: 'Minimalist Paper',
    description: 'Warm off-white ledger layout with deep slate brand colour and hairline borders.',
    defaultFontPairing: 'dm_sans_inter',
    radius: RADIUS_TOKENS.sm,
    palette: {
      primary: '#1e3a5f',
      secondary: '#57534e',
      accent: '#1e3a5f',
      background: '#faf8f5',
      surface: '#ffffff',
      surfaceMuted: '#f2efe9',
      text: '#1c1917',
      textMuted: '#57534e',
      border: '#e5e0d5',
    },
  },
  modern_dark: {
    id: 'modern_dark',
    label: 'Evening Archive',
    description: 'Warm charcoal surfaces with collapsible left sidebar and single crimson brand colour.',
    defaultFontPairing: 'jakarta_mono',
    radius: RADIUS_TOKENS.md,
    palette: {
      primary: '#9f1239',
      secondary: '#a8a29e',
      accent: '#9f1239',
      background: '#161412',
      surface: '#1f1c19',
      surfaceMuted: '#292521',
      text: '#f5f2eb',
      textMuted: '#a8a29e',
      border: '#342f2a',
    },
  },
  edtech_pw: {
    id: 'edtech_pw',
    label: 'Study Desk',
    description: 'Structured sidebar workspace on warm off-white paper with deep pine brand accents.',
    defaultFontPairing: 'merriweather_source',
    radius: RADIUS_TOKENS.md,
    palette: {
      primary: '#14532d',
      secondary: '#57534e',
      accent: '#14532d',
      background: '#faf7f2',
      surface: '#ffffff',
      surfaceMuted: '#f3efe6',
      text: '#1c1917',
      textMuted: '#57534e',
      border: '#e5dfd3',
    },
  },
};

export const FONT_PAIRINGS: Record<
  FontPairing,
  { label: string; display: string; body: string; mono: string; preview: string }
> = {
  merriweather_source: {
    label: 'Source Serif 4 + Inter',
    display: "'Source Serif 4', Georgia, serif",
    body: "'Inter', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
    preview: 'Editorial Serif & Sans',
  },
  dm_sans_inter: {
    label: 'Fraunces + Public Sans',
    display: "'Fraunces', Georgia, serif",
    body: "'Public Sans', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
    preview: 'Bookish Display & Grotesque',
  },
  jakarta_mono: {
    label: 'Source Serif 4 + Public Sans',
    display: "'Source Serif 4', Georgia, serif",
    body: "'Public Sans', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
    preview: 'Classic Contrast',
  },
};
