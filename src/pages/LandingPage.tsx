import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Database,
  Layers,
  Lock,
  Palette,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { applyTenantTheme } from '../theme/applyTheme';
import { normalizeCollegeBranding, type CollegeRow, type TenantBranding } from '../types/domain';
import { BrandMark } from '../components/BrandMark';

const PRESET_BADGE: Record<string, string> = {
  modern_dark: 'Modern Dark',
  classic_academic: 'Classic Academic',
  minimalist_light: 'Minimalist Light',
};

export const LandingPage: React.FC = () => {
  const [tenants, setTenants] = useState<TenantBranding[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    applyTenantTheme(null);
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const { data, error } = await supabase.rpc('list_public_colleges');
        if (error) setErr(error.message);
        else setTenants(((data as CollegeRow[]) ?? []).map(normalizeCollegeBranding));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="min-h-screen cos-bg cos-text">
      <header className="border-b cos-header-bar backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl cos-hero-mark flex items-center justify-center font-bold shadow-lg">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <span className="font-display font-extrabold text-lg tracking-tight">CampusOS</span>
              <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full cos-badge-info border cos-border">
                Multi-Tenant White-Label
              </span>
            </div>
          </div>

          <Link
            to="/platform-admin/login"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl cos-surface border cos-border hover:cos-surface-muted text-xs font-semibold cos-text transition"
          >
            <ShieldCheck className="h-4 w-4 cos-secondary-text" />
            Platform Super Admin
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        {/* Hero */}
        <section className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full cos-badge-success border cos-border text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5" /> Dynamic Interface Shifting • Zero-Join RLS • 20,000+ Seeded Records
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              One Hyperscale Engine.
              <span className="block cos-gradient-text">
                Every College Gets Its Own Identity.
              </span>
            </h1>
            <p className="cos-text-muted text-base sm:text-lg max-w-2xl">
              Select an institution below to experience live pre-login white-labeling—different colors, typography, crest, and structural layout shell—backed by strict Postgres Row-Level Security and sub-100ms trigram search across 10,000+ students per campus.
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            {[
              { icon: Palette, title: '3 Layout Shells', desc: 'Modern Dark, Classic Academic & Minimalist Light' },
              { icon: Lock, title: 'Zero-Join RLS', desc: 'JWT app_metadata college_id + cross-tenant login trap' },
              { icon: Database, title: '10k+ Scale', desc: 'pg_trgm GIN indexes & keyset pagination' },
              { icon: Building2, title: 'Full Campus Suite', desc: 'Courses, Attendance, Grades, Fees, Map & Content' },
            ].map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="p-4 cos-card space-y-1.5">
                  <Icon className="h-5 w-5 cos-primary-text" />
                  <div className="font-semibold text-sm">{f.title}</div>
                  <div className="text-xs cos-text-muted leading-relaxed">{f.desc}</div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Configuration Check */}
        {!isSupabaseConfigured && (
          <section className="rounded-2xl border cos-alert-warning p-6 space-y-3">
            <div className="flex items-center gap-2 font-semibold">
              <Terminal className="h-5 w-5" /> Supabase Environment Setup Required
            </div>
            <p className="text-sm cos-text">
              CampusOS enforces real Supabase Auth, Postgres Row-Level Security, and Edge Functions with zero client-side security bypasses. Create a{' '}
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">.env</code> file from{' '}
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">.env.example</code> and push{' '}
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">supabase/migrations/</code> +{' '}
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">supabase/seed.sql</code> to load the 3 colleges and 20,600+ seeded students.
            </p>
          </section>
        )}

        {/* Institution Selector */}
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold">Select a Campus Portal</h2>
              <p className="text-sm cos-text-muted">
                Each portal renders its database-driven theme before authentication.
              </p>
            </div>
          </div>

          {loading ? (
            <div className="grid md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-56 cos-card animate-pulse" />
              ))}
            </div>
          ) : err ? (
            <div className="p-6 rounded-2xl border cos-alert-danger text-sm">
              Failed to load institutions: {err}
            </div>
          ) : tenants.length === 0 ? (
            <div className="p-8 cos-card text-center cos-text-muted text-sm">
              No colleges found yet. Apply <code>supabase/migrations/</code> and <code>supabase/seed.sql</code> to populate Aether Tech, St. Aurelius, and Nordic Design University.
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-6">
              {tenants.map((t) => (
                <Link
                  key={t.id}
                  to={`/${t.slug}/login`}
                  className="group rounded-2xl overflow-hidden border transition-all hover:-translate-y-1 flex flex-col justify-between"
                  style={{
                    backgroundColor: t.palette.surface,
                    borderColor: t.palette.border,
                    color: t.palette.text,
                  }}
                >
                  <div className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <BrandMark tenant={t} size="md" />
                      <span
                        className="text-[11px] font-semibold px-2.5 py-1 rounded-full"
                        style={{
                          backgroundColor: `${t.palette.primary}22`,
                          color: t.palette.primary,
                        }}
                      >
                        {PRESET_BADGE[t.layout_preset] ?? t.layout_preset}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display font-bold text-lg leading-snug">{t.name}</h3>
                      <p className="text-xs mt-1 opacity-75 line-clamp-2">{t.tagline}</p>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      {[t.palette.primary, t.palette.secondary, t.palette.accent, t.palette.background].map(
                        (hex, idx) => (
                          <span
                            key={idx}
                            className="h-4 w-4 rounded-full border cos-border"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        )
                      )}
                      <span className="ml-2 text-[11px] opacity-70 font-mono">/{t.slug}</span>
                    </div>
                  </div>

                  <div
                    className="px-6 py-3.5 border-t flex items-center justify-between text-xs font-semibold"
                    style={{
                      borderColor: t.palette.border,
                      backgroundColor: t.palette.surfaceMuted,
                    }}
                  >
                    <span>{t.status === 'active' ? 'Enter Branded Portal' : 'Portal Suspended'}</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
