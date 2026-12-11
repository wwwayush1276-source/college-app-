import { FONT_PAIRINGS, LAYOUT_PRESETS } from './presets';
import type { TenantBranding } from '../types/domain';

export function applyTenantTheme(
  branding: Pick<TenantBranding, 'layout_preset' | 'font_pairing' | 'palette'> | null
) {
  const root = document.documentElement;

  const preset = branding?.layout_preset ?? 'modern_dark';
  const presetCfg = LAYOUT_PRESETS[preset];
  const palette = branding?.palette ?? presetCfg.palette;
  const fonts = FONT_PAIRINGS[branding?.font_pairing ?? presetCfg.defaultFontPairing];

  root.setAttribute('data-preset', preset);

  // CampusOS scoped tokens
  root.style.setProperty('--cos-primary', palette.primary);
  root.style.setProperty('--cos-secondary', palette.secondary);
  root.style.setProperty('--cos-accent', palette.accent);
  root.style.setProperty('--cos-bg', palette.background);
  root.style.setProperty('--cos-surface', palette.surface);
  root.style.setProperty('--cos-surface-muted', palette.surfaceMuted);
  root.style.setProperty('--cos-text', palette.text);
  root.style.setProperty('--cos-text-muted', palette.textMuted);
  root.style.setProperty('--cos-border', palette.border);
  root.style.setProperty('--cos-radius', presetCfg.radius);
  root.style.setProperty('--cos-font-display', fonts.display);
  root.style.setProperty('--cos-font-body', fonts.body);
  root.style.setProperty('--cos-font-mono', fonts.mono);

  // Standard semantic aliases required by CollegeThemeContext
  root.style.setProperty('--primary', palette.primary);
  root.style.setProperty('--surface', palette.surface);
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--radius', presetCfg.radius);
  root.style.setProperty('--font-family', fonts.body);
}
