import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Database,
  Layers,
  Lock,
  Palette,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { RequestCollegeSchema } from '../lib/schemas';
import { applyTenantTheme } from '../theme/applyTheme';
import { normalizeCollegeBranding, type CollegeRow, type TenantBranding } from '../types/domain';
import { BrandMark } from '../components/BrandMark';
import { AIInspectorTrigger } from '../components/AIInspectorDrawer';
import { ModalDialog } from '../components/ModalDialog';

const PRESET_BADGE: Record<string, string> = {
  modern_dark: 'Modern Dark',
  classic_academic: 'Classic Academic',
  minimalist_light: 'Minimalist Light',
  edtech_pw: 'PW Learning Hub',
};

export const LandingPage: React.FC = () => {
  const [tenants, setTenants] = useState<TenantBranding[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [reqSubmitting, setReqSubmitting] = useState(false);
  const [reqMsg, setReqMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [reqForm, setReqForm] = useState({
    college_name: '',
    slug: '',
    short_name: '',
    tagline: 'Unified Campus Operating System',
    layout_preset: 'minimalist_light' as 'modern_dark' | 'classic_academic' | 'minimalist_light' | 'edtech_pw',
    font_pairing: 'dm_sans_inter' as 'jakarta_mono' | 'merriweather_source' | 'dm_sans_inter',
    requester_name: '',
    requester_email: '',
    notes: '',
    website: '',
  });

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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-xl cos-hero-mark flex items-center justify-center font-bold shadow-lg">
              <Layers className="h-5 w-5" />
            </div>
            <div className="flex items-center flex-wrap gap-2 min-w-0">
              <span className="font-display font-extrabold text-lg tracking-tight">CampusOS</span>
              <span className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded-full cos-badge-info border cos-border whitespace-nowrap">
                Multi-Tenant White-Label
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <AIInspectorTrigger compact />
            <button
              type="button"
              onClick={() => {
                setReqMsg(null);
                setShowRequestModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl cos-primary-bg text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4 shrink-0" />
              Register College
            </button>
            <Link
              to="/platform-admin/login"
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl cos-surface border cos-border hover:cos-surface-muted text-xs font-semibold cos-text whitespace-nowrap transition"
            >
              <ShieldCheck className="h-4 w-4 cos-secondary-text shrink-0" />
              Super Admin
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        {/* Hero */}
        <section className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full cos-badge-success border cos-border text-xs font-medium">
              <Sparkles className="h-3.5 w-3.5" /> Dynamic Interface Shifting • Zero-Join RLS • Indexed Pagination
            </div>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
              One Multi-Tenant Engine.
              <span className="block cos-gradient-text">
                Every College Gets Its Own Identity.
              </span>
            </h1>
            <p className="cos-text-muted text-base sm:text-lg max-w-2xl">
              Select an institution below to experience live pre-login white-labeling—different colors, typography, crest, and structural layout shell—backed by Postgres Row-Level Security with pg_trgm GIN indexes and keyset pagination for large student lists.
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            {[
              { icon: Palette, title: '4 Layout Shells', desc: 'Modern Dark, Classic Academic, Minimalist Light & PW Hub' },
              { icon: Lock, title: 'Zero-Join RLS', desc: 'JWT app_metadata college_id + cross-tenant login trap' },
              { icon: Database, title: 'Indexed Pagination', desc: 'pg_trgm GIN indexes & keyset pagination for large student lists' },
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
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">supabase/seed.sql</code> for local development sample colleges and synthetic student records (dev-only; never run on production).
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
              No colleges registered yet. Click <strong>Register Your College</strong> above or onboard an institution from the Platform Super Admin console.
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-6">
              {tenants.map((t) => {
                const isSuspended = t.status !== 'active';
                const cardBody = (
                  <>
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
                      <span>{isSuspended ? 'Portal Suspended' : 'Enter Branded Portal'}</span>
                      {!isSuspended && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
                    </div>
                  </>
                );

                return isSuspended ? (
                  <div
                    key={t.id}
                    aria-disabled="true"
                    className="rounded-2xl overflow-hidden border opacity-75 cursor-not-allowed flex flex-col justify-between"
                    style={{
                      backgroundColor: t.palette.surface,
                      borderColor: t.palette.border,
                      color: t.palette.text,
                    }}
                  >
                    {cardBody}
                  </div>
                ) : (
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
                    {cardBody}
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <ModalDialog
        open={showRequestModal}
        title="Request College Onboarding"
        closeLabel="Close request modal"
        onClose={() => setShowRequestModal(false)}
      >
            <p className="text-xs cos-text-muted">
              Submit your institution details. The Platform Super Admin will be notified by email to approve or reject your request.
            </p>
            {reqMsg && (
              <div className={`p-3 rounded-xl border text-xs ${reqMsg.type === 'ok' ? 'cos-alert-success' : 'cos-alert-danger'}`}>
                {reqMsg.text}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setReqMsg(null);
                const parsed = RequestCollegeSchema.safeParse(reqForm);
                if (!parsed.success) {
                  setReqMsg({ type: 'err', text: parsed.error.issues[0]?.message ?? 'Invalid form fields' });
                  return;
                }
                setReqSubmitting(true);
                const { data, error } = await supabase.functions.invoke('request-college', {
                  body: reqForm,
                });
                setReqSubmitting(false);
                if (error || data?.error) {
                  let msg = data?.error ?? error?.message ?? 'Submission failed';
                  const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } } | null)?.context;
                  if (!data?.error && ctx && typeof ctx.json === 'function') {
                    try {
                      const errBody = await ctx.json();
                      if (errBody?.error) msg = errBody.error;
                    } catch {
                      // ignore parse failure
                    }
                  }
                  setReqMsg({ type: 'err', text: msg });
                  return;
                }
                setReqMsg({
                  type: 'ok',
                  text: 'Request submitted! The Super Admin has been notified for approval.',
                });
                setReqForm({
                  college_name: '',
                  slug: '',
                  short_name: '',
                  tagline: 'Unified Campus Operating System',
                  layout_preset: 'minimalist_light',
                  font_pairing: 'dm_sans_inter',
                  requester_name: '',
                  requester_email: '',
                  notes: '',
                  website: '',
                });
              }}
              className="space-y-3"
            >
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  required
                  aria-label="College full name"
                  placeholder="College Full Name"
                  value={reqForm.college_name}
                  onChange={(e) => setReqForm({ ...reqForm, college_name: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                />
                <input
                  required
                  aria-label="College URL slug"
                  placeholder="Slug (e.g. mmmut-gorakhpur)"
                  value={reqForm.slug}
                  onChange={(e) => setReqForm({ ...reqForm, slug: e.target.value.toLowerCase() })}
                  className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                />
                <input
                  required
                  aria-label="College short name"
                  placeholder="Short Name (e.g. MMMUT)"
                  value={reqForm.short_name}
                  onChange={(e) => setReqForm({ ...reqForm, short_name: e.target.value })}
                  className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                />
                <select
                  aria-label="Theme layout preset"
                  value={reqForm.layout_preset}
                  onChange={(e) =>
                    setReqForm({ ...reqForm, layout_preset: e.target.value as 'modern_dark' | 'classic_academic' | 'minimalist_light' | 'edtech_pw' })
                  }
                  className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                >
                  <option value="modern_dark">Modern Tech</option>
                  <option value="classic_academic">Classic Academic</option>
                  <option value="minimalist_light">Minimalist Mobile-First</option>
                  <option value="edtech_pw">PW Learning Hub</option>
                </select>
                <input
                  required
                  aria-label="Your name"
                  placeholder="Your Name"
                  value={reqForm.requester_name}
                  onChange={(e) => setReqForm({ ...reqForm, requester_name: e.target.value })}
                  className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                />
                <input
                  required
                  type="email"
                  aria-label="Your admin email"
                  placeholder="Your Admin Email"
                  value={reqForm.requester_email}
                  onChange={(e) => setReqForm({ ...reqForm, requester_email: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                />
                <input
                  type="text"
                  name="website"
                  value={reqForm.website}
                  onChange={(e) => setReqForm({ ...reqForm, website: e.target.value })}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                />
                <textarea
                  rows={2}
                  aria-label="Optional notes for Super Admin"
                  placeholder="Optional notes for Super Admin"
                  value={reqForm.notes}
                  onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })}
                  className="sm:col-span-2 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRequestModal(false)}
                  className="px-4 py-2 rounded-xl border cos-border text-xs"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={reqSubmitting}
                  className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
                >
                  {reqSubmitting ? 'Submitting…' : 'Submit Request'}
                </button>
              </div>
            </form>
      </ModalDialog>
    </div>
  );
};
