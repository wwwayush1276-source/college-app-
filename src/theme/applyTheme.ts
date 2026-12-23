import { FONT_PAIRINGS, LAYOUT_PRESETS } from './presets';
import { applyDesignTokensToRoot } from './tokens';
import type { FontPairing, TenantBranding } from '../types/domain';

const GOOGLE_FONT_URLS: Record<FontPairing, string> = {
  merriweather_source:
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..700&display=swap',
  dm_sans_inter:
    'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=JetBrains+Mono:wght@400;500;600&family=Public+Sans:wght@400;500;600;700&display=swap',
  jakarta_mono:
    'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Public+Sans:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600;8..60,700&display=swap',
};

function loadFontPairingStylesheet(pairing: FontPairing) {
  if (typeof document === 'undefined') return;
  const href = GOOGLE_FONT_URLS[pairing];
  const existing = document.getElementById('cos-dynamic-fonts') as HTMLLinkElement | null;
  if (existing) {
    if (existing.getAttribute('href') !== href) {
      existing.href = href;
    }
    return;
  }
  const link = document.createElement('link');
  link.id = 'cos-dynamic-fonts';
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

function getOnPrimaryColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#ffffff';
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parseInt(clean.slice(0, 2), 16));
  const g = toLinear(parseInt(clean.slice(2, 4), 16));
  const b = toLinear(parseInt(clean.slice(4, 6), 16));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.35 ? '#1c1917' : '#ffffff';
}

export function applyTenantTheme(
  branding: Pick<TenantBranding, 'layout_preset' | 'font_pairing' | 'palette'> | null
) {
  const root = document.documentElement;
  applyDesignTokensToRoot(root);

  const preset = branding?.layout_preset ?? 'classic_academic';
  const presetCfg = LAYOUT_PRESETS[preset];
  const palette = branding?.palette ?? presetCfg.palette;
  const pairing = branding?.font_pairing ?? presetCfg.defaultFontPairing;
  const fonts = FONT_PAIRINGS[pairing];

  loadFontPairingStylesheet(pairing);

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', palette.background);
  }

  root.setAttribute('data-preset', preset);

  // Preserve every college's own palette colours; single-brand defaults only apply when branding is null
  const secondaryColor = branding ? palette.secondary : palette.textMuted;
  const accentColor = branding ? palette.accent : palette.primary;

  root.style.setProperty('--cos-primary', palette.primary);
  root.style.setProperty('--cos-secondary', secondaryColor);
  root.style.setProperty('--cos-accent', accentColor);
  root.style.setProperty('--cos-on-primary', getOnPrimaryColor(palette.primary));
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
  root.style.setProperty('--accent', accentColor);
  root.style.setProperty('--radius', presetCfg.radius);
  root.style.setProperty('--font-family', fonts.body);
}
