import React, { useEffect, useRef, useState } from 'react';
import { Check, Eye, Palette, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import { BrandingFormSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { FONT_PAIRINGS, LAYOUT_PRESETS } from '../theme/presets';
import type { FontPairing, LayoutPreset, TenantBranding, ThemePalette } from '../types/domain';

const PALETTE_FIELDS: Array<{ key: keyof ThemePalette; label: string }> = [
  { key: 'primary', label: 'Primary Brand' },
  { key: 'secondary', label: 'Secondary Accent' },
  { key: 'accent', label: 'Highlight Accent' },
  { key: 'background', label: 'Canvas Background' },
  { key: 'surface', label: 'Card Surface' },
  { key: 'surfaceMuted', label: 'Muted Surface' },
  { key: 'text', label: 'Primary Text' },
  { key: 'textMuted', label: 'Muted Text' },
  { key: 'border', label: 'Border Hairline' },
];

export const BrandStudioPage: React.FC = () => {
  const { college: tenant, setLivePreviewCollege, refreshCollege } = useCollegeTheme();

  const [draft, setDraft] = useState<TenantBranding | null>(tenant);
  const lastTenantIdRef = useRef<string | null>(tenant?.id ?? null);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (tenant && (tenant.id !== lastTenantIdRef.current || !draft)) {
      lastTenantIdRef.current = tenant.id;
      setDraft(tenant);
    }
  }, [tenant, draft]);

  if (!tenant || !draft) return null;

  const updateDraft = (next: TenantBranding) => {
    setDraft(next);
    setLivePreviewCollege(next);
  };

  const applyPreset = (presetId: LayoutPreset) => {
    const cfg = LAYOUT_PRESETS[presetId];
    updateDraft({
      ...draft,
      layout_preset: presetId,
      font_pairing: cfg.defaultFontPairing,
      palette: { ...cfg.palette },
    });
  };

  const handleAssetUpload = async (file: File | undefined, kind: 'logo' | 'map') => {
    if (!file) return;
    setUploadingAsset(true);
    setMessage(null);
    const ext = file.name.split('.').pop() ?? 'png';
    const path = `${tenant.id}/${kind}-${Date.now()}.${ext}`;

    const { error } = await supabase.storage.from('campus-assets').upload(path, file, {
      upsert: true,
      contentType: file.type,
    });
    setUploadingAsset(false);

    if (error) {
      setMessage({ type: 'err', text: `Upload failed: ${error.message}` });
      return;
    }

    const { data: pub } = supabase.storage.from('campus-assets').getPublicUrl(path);
    if (kind === 'logo') {
      updateDraft({ ...draft, logo_url: pub.publicUrl });
    } else {
      updateDraft({ ...draft, map_image_url: pub.publicUrl });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const parsed = BrandingFormSchema.safeParse({
      ...draft,
      logo_url: draft.logo_url || null,
      map_image_url: draft.map_image_url || null,
    });

    if (!parsed.success) {
      setMessage({ type: 'err', text: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }

    setSaving(true);
    const { data, error } = await supabase.functions.invoke('update-tenant-branding', {
      body: {
        name: parsed.data.name,
        short_name: parsed.data.short_name,
        tagline: parsed.data.tagline,
        logo_url: parsed.data.logo_url || null,
        map_image_url: parsed.data.map_image_url || null,
        layout_preset: parsed.data.layout_preset,
        font_pairing: parsed.data.font_pairing,
        palette: parsed.data.palette,
      },
    });
    setSaving(false);

    if (error || data?.error) {
      let msg = data?.error ?? error?.message ?? 'Failed to save branding';
      const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } } | null)?.context;
      if (!data?.error && ctx && typeof ctx.json === 'function') {
        try {
          const parsedErr = await ctx.json();
          if (parsedErr?.error) msg = parsedErr.error;
        } catch {
          // ignore parse failure
        }
      }
      setMessage({ type: 'err', text: msg });
      return;
    }

    await refreshCollege();
    setMessage({ type: 'ok', text: 'College theme, logo & layout preset saved via Edge Function!' });
  };

  const handleReset = async () => {
    const fresh = await refreshCollege();
    if (fresh) setDraft(fresh);
    setMessage(null);
  };

  return (
    <div className="space-y-6">
      <div className="cos-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Palette className="h-6 w-6 cos-primary-text" /> College Branding Studio
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            Live-edit your college&apos;s layout preset, colors, typography, and crest logo — persisted directly to Supabase with RLS & audit logging.
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border cos-border text-xs font-semibold cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Unsaved
        </button>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            message.type === 'ok' ? 'cos-alert-success' : 'cos-alert-danger'
          }`}
        >
          <Check className="h-4 w-4 shrink-0" /> {message.text}
        </div>
      )}

      {/* Live Preview Strip */}
      <div className="cos-card p-5 space-y-3">
        <div className="flex items-center justify-between text-xs font-semibold cos-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-4 w-4 cos-primary-text" /> Live Identity Preview
          </span>
          <span className="font-mono-code">
            Preset: {LAYOUT_PRESETS[draft.layout_preset].label} • --primary: {draft.palette.primary}
          </span>
        </div>
        <div className="p-4 rounded-xl cos-surface-muted border cos-border flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <BrandMark tenant={draft} size="md" />
            <div className="min-w-0">
              <div className="font-display font-bold text-base truncate">{draft.name}</div>
              <div className="text-xs cos-text-muted truncate">{draft.tagline}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-lg cos-primary-bg text-xs font-semibold">Primary Action</span>
            <span className="px-3 py-1.5 rounded-lg cos-secondary-bg text-xs font-semibold">Secondary</span>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Layout Preset Switcher */}
        <section className="cos-card p-6 space-y-4">
          <div className="flex items-center gap-2 font-display font-bold text-base">
            <Sparkles className="h-4 w-4 cos-primary-text" /> 1. Structural Layout Preset
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(Object.keys(LAYOUT_PRESETS) as LayoutPreset[]).map((key) => {
              const cfg = LAYOUT_PRESETS[key];
              const active = draft.layout_preset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(key)}
                  className={`p-4 rounded-xl border text-left transition cursor-pointer ${
                    active ? 'ring-2 ring-offset-1' : 'hover:opacity-90'
                  }`}
                  style={{
                    backgroundColor: cfg.palette.surface,
                    color: cfg.palette.text,
                    borderColor: active ? cfg.palette.primary : cfg.palette.border,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-sm">{cfg.label}</span>
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundColor: cfg.palette.primary }}
                    />
                  </div>
                  <p className="text-xs mt-1.5 opacity-80">{cfg.description}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Identity & Assets */}
        <section className="cos-card p-6 space-y-4">
          <h2 className="font-display font-bold text-base">2. Institutional Identity & Crest</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="brand-name" className="text-xs font-semibold">College Full Name</label>
              <input
                id="brand-name"
                value={draft.name}
                onChange={(e) => updateDraft({ ...draft, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="brand-short-name" className="text-xs font-semibold">Short Brand Mark</label>
              <input
                id="brand-short-name"
                value={draft.short_name}
                onChange={(e) => updateDraft({ ...draft, short_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="brand-tagline" className="text-xs font-semibold">Campus Tagline</label>
              <input
                id="brand-tagline"
                value={draft.tagline}
                onChange={(e) => updateDraft({ ...draft, tagline: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="brand-logo-url" className="text-xs font-semibold">College Crest / Logo URL</label>
              <div className="flex gap-2">
                <input
                  id="brand-logo-url"
                  placeholder="https://... or upload"
                  value={draft.logo_url ?? ''}
                  onChange={(e) => updateDraft({ ...draft, logo_url: e.target.value || null })}
                  className="flex-1 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-xs"
                />
                <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border cos-border text-xs font-semibold cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingAsset ? '…' : 'Upload'}
                  <input
                    type="file"
                    aria-label="Upload college logo"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleAssetUpload(e.target.files?.[0], 'logo')}
                  />
                </label>
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="brand-font-pairing" className="text-xs font-semibold">Typography Pairing</label>
              <select
                id="brand-font-pairing"
                value={draft.font_pairing}
                onChange={(e) => updateDraft({ ...draft, font_pairing: e.target.value as FontPairing })}
                className="w-full px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
              >
                {(Object.keys(FONT_PAIRINGS) as FontPairing[]).map((fk) => (
                  <option key={fk} value={fk}>
                    {FONT_PAIRINGS[fk].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* 3. Color Palette Tokens */}
        <section className="cos-card p-6 space-y-4">
          <h2 className="font-display font-bold text-base">3. Custom Color Palette Tokens</h2>
          <div className="grid sm:grid-cols-3 gap-4">
            {PALETTE_FIELDS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3 p-3 rounded-xl cos-surface-muted border cos-border">
                <div>
                  <div className="text-xs font-semibold">{label}</div>
                  <div className="text-[11px] font-mono-code cos-text-muted">{draft.palette[key]}</div>
                </div>
                <input
                  type="color"
                  aria-label={`${label} color`}
                  value={draft.palette[key]}
                  onChange={(e) =>
                    updateDraft({
                      ...draft,
                      palette: { ...draft.palette, [key]: e.target.value },
                    })
                  }
                  className="h-9 w-12 rounded cursor-pointer border-0 bg-transparent"
                />
              </div>
            ))}
          </div>
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl cos-primary-bg text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving to Supabase…' : 'Save Branding to Supabase'}
          </button>
        </div>
      </form>
    </div>
  );
};
