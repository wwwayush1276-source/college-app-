import type { FontPairing, LayoutPreset, ThemePalette } from '../types/domain';

export interface PresetConfig {
  id: LayoutPreset;
  label: string;
  description: string;
  defaultFontPairing: FontPairing;
  radius: string;
  palette: ThemePalette;
}

export const LAYOUT_PRESETS: Record<LayoutPreset, PresetConfig> = {
  modern_dark: {
    id: 'modern_dark',
    label: 'Modern Tech',
    description: 'Dark glassmorphic UI with collapsible left sidebar and neon indigo accents.',
    defaultFontPairing: 'jakarta_mono',
    radius: '0.875rem',
    palette: {
      primary: '#6366f1',
      secondary: '#10b981',
      accent: '#38bdf8',
      background: '#0b1120',
      surface: '#111827',
      surfaceMuted: '#1e293b',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      border: '#1e293b',
    },
  },
  classic_academic: {
    id: 'classic_academic',
    label: 'Classic Academic',
    description: 'Crisp light ivory/navy university UI with top horizontal navigation bar and serif headings.',
    defaultFontPairing: 'merriweather_source',
    radius: '0.5rem',
    palette: {
      primary: '#7f1d1d',
      secondary: '#b45309',
      accent: '#1e3a8a',
      background: '#faf7f0',
      surface: '#ffffff',
      surfaceMuted: '#f3ede0',
      text: '#1c1917',
      textMuted: '#57534e',
      border: '#e5dcc8',
    },
  },
  minimalist_light: {
    id: 'minimalist_light',
    label: 'Minimalist Mobile-First',
    description: 'High-contrast clean card UI with floating pill navigation and Swiss typography.',
    defaultFontPairing: 'dm_sans_inter',
    radius: '0.625rem',
    palette: {
      primary: '#2563eb',
      secondary: '#0d9488',
      accent: '#0284c7',
      background: '#f8fafc',
      surface: '#ffffff',
      surfaceMuted: '#f1f5f9',
      text: '#0f172a',
      textMuted: '#64748b',
      border: '#e2e8f0',
    },
  },
  edtech_pw: {
    id: 'edtech_pw',
    label: 'PW Learning Hub',
    description: 'PW-style study workspace with clean white cards, left sidebar, mobile bottom bar, and batch course cards.',
    defaultFontPairing: 'jakarta_mono',
    radius: '0.875rem',
    palette: {
      primary: '#5a4bda',
      secondary: '#10b981',
      accent: '#f59e0b',
      background: '#f4f6fb',
      surface: '#ffffff',
      surfaceMuted: '#eef2ff',
      text: '#1b2124',
      textMuted: '#5a6470',
      border: '#e2e8f0',
    },
  },
};

export const FONT_PAIRINGS: Record<
  FontPairing,
  { label: string; display: string; body: string; mono: string; preview: string }
> = {
  jakarta_mono: {
    label: 'Plus Jakarta Sans + JetBrains Mono',
    display: "'Plus Jakarta Sans', system-ui, sans-serif",
    body: "'Plus Jakarta Sans', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
    preview: 'Geometric Precision',
  },
  merriweather_source: {
    label: 'Merriweather Serif + Source Sans 3',
    display: "'Merriweather', Georgia, serif",
    body: "'Source Sans 3', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
    preview: 'Collegiate Editorial',
  },
  dm_sans_inter: {
    label: 'DM Sans + Inter',
    display: "'DM Sans', system-ui, sans-serif",
    body: "'Inter', system-ui, sans-serif",
    mono: "'JetBrains Mono', monospace",
    preview: 'Swiss Minimalist',
  },
};
