export const TYPE_SCALE = {
  xs: '12px',
  sm: '14px',
  base: '16px',
  lg: '20px',
  xl: '28px',
  display: '40px',
} as const;

export const RADIUS_TOKENS = {
  sm: '4px',
  md: '6px',
} as const;

export const TYPOGRAPHY_TOKENS = {
  display: "'Source Serif 4', Georgia, serif",
  body: "'Inter', system-ui, sans-serif",
  mono: "'JetBrains Mono', monospace",
} as const;

export const DEFAULT_COLOR_TOKENS = {
  primary: '#7f1d1d',
  secondary: '#57534e',
  accent: '#7f1d1d',
  background: '#faf7f2',
  surface: '#ffffff',
  surfaceMuted: '#f3efe6',
  text: '#1c1917',
  textMuted: '#57534e',
  border: '#e5dfd3',
  success: '#15803d',
  warning: '#b45309',
  danger: '#b91c1c',
  info: '#7f1d1d',
  onPrimary: '#ffffff',
} as const;

export const DESIGN_TOKENS = {
  colors: DEFAULT_COLOR_TOKENS,
  typography: TYPOGRAPHY_TOKENS,
  typeScale: TYPE_SCALE,
  radius: RADIUS_TOKENS,
} as const;

/**
 * Applies typography scale and radius tokens to :root so CSS custom properties
 * in index.css stay synchronized with src/theme/tokens.ts.
 */
export function applyDesignTokensToRoot(root: HTMLElement = document.documentElement): void {
  root.style.setProperty('--cos-text-xs', TYPE_SCALE.xs);
  root.style.setProperty('--cos-text-sm', TYPE_SCALE.sm);
  root.style.setProperty('--cos-text-base', TYPE_SCALE.base);
  root.style.setProperty('--cos-text-lg', TYPE_SCALE.lg);
  root.style.setProperty('--cos-text-xl', TYPE_SCALE.xl);
  root.style.setProperty('--cos-text-display', TYPE_SCALE.display);
  root.style.setProperty('--cos-radius-sm', RADIUS_TOKENS.sm);
  root.style.setProperty('--cos-radius', RADIUS_TOKENS.md);
}
