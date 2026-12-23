import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus, ShieldCheck, Terminal } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { RequestCollegeSchema } from '../lib/schemas';
import { useAuth } from '../contexts/AuthContext';
import { useAITelemetry } from '../context/AITelemetryContext';
import { applyTenantTheme } from '../theme/applyTheme';
import { normalizeCollegeBranding, type CollegeRow, type TenantBranding } from '../types/domain';
import { BrandMark } from '../components/BrandMark';
import { AIInspectorTrigger } from '../components/AIInspectorDrawer';
import { ModalDialog } from '../components/ModalDialog';

const PLATFORM_CAPABILITIES = [
  {
    num: '01',
    title: 'Attendance tracking and 75% warnings',
    detail: 'Students see attendance across every enrolled course and get clear warnings before falling behind.',
  },
  {
    num: '02',
    title: 'Classes, timetables, and semester grades',
    detail: 'Faculty record grades and sessions while students follow weekly schedules and transcripts.',
  },
  {
    num: '03',
    title: 'Fee status, notices, and campus contacts',
    detail: 'Check pending fee balances, read pinned announcements, and find emergency or office contacts.',
  },
  {
    num: '04',
    title: 'Student directory and interactive campus map',
    detail: 'Administrators filter large student rosters, import CSV lists, and maintain campus buildings.',
  },
] as const;

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const { judgeMode } = useAITelemetry();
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
    tagline: 'Unified Campus Portal',
    layout_preset: 'classic_academic' as 'modern_dark' | 'classic_academic' | 'minimalist_light' | 'edtech_pw',
    font_pairing: 'merriweather_source' as 'jakarta_mono' | 'merriweather_source' | 'dm_sans_inter',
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
      <header className="border-b cos-header-bar sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 min-h-16 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <span className="font-display font-bold cos-type-lg tracking-tight cos-text">
              CampusOS
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {(Boolean(user) || judgeMode) && <AIInspectorTrigger compact />}
            <button
              type="button"
              onClick={() => {
                setReqMsg(null);
                setShowRequestModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md cos-primary-bg cos-type-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              Register College
            </button>
            <Link
              to="/platform-admin/login"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md cos-surface border cos-border hover:cos-surface-muted cos-type-xs font-semibold cos-text whitespace-nowrap transition"
            >
              <ShieldCheck className="h-3.5 w-3.5 cos-text-muted shrink-0" />
              Super Admin
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-14">
        {/* Hero */}
        <section className="space-y-8 pb-10 border-b cos-border">
          <div className="max-w-3xl space-y-4">
            <h1 className="font-display font-bold cos-type-xl sm:text-[40px] sm:leading-[1.15] tracking-tight">
              Manage attendance, classes, fees, and campus notices in one portal for your college.
            </h1>
            <p className="cos-text-muted cos-type-base max-w-2xl">
              Students, faculty, and college administrators each sign into their own institution&apos;s workspace with their college colours, crest, and records kept separate.
            </p>
          </div>

          <ol className="divide-y cos-border border-t cos-border">
            {PLATFORM_CAPABILITIES.map((item) => (
              <li key={item.num} className="py-4 grid sm:grid-cols-12 gap-2 sm:gap-6 items-baseline">
                <span className="sm:col-span-1 font-mono-code cos-type-xs font-semibold cos-primary-text cos-tabular">
                  {item.num}
                </span>
                <span className="sm:col-span-4 font-semibold cos-type-sm cos-text">
                  {item.title}
                </span>
                <span className="sm:col-span-7 cos-type-sm cos-text-muted">
                  {item.detail}
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Configuration Check */}
        {!isSupabaseConfigured && (
          <section className="rounded-md border cos-alert-warning p-5 space-y-2">
            <div className="flex items-center gap-2 font-semibold cos-type-sm">
              <Terminal className="h-4 w-4" /> Supabase Environment Setup Required
            </div>
            <p className="cos-type-sm cos-text">
              Create a <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">.env</code> file from{' '}
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">.env.example</code> and apply{' '}
              <code className="px-1.5 py-0.5 rounded cos-surface-muted font-mono-code">supabase/migrations/</code> to connect your database.
            </p>
          </section>
        )}

        {/* Institution Directory */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display font-bold cos-type-xl">College Portals</h2>
              <p className="cos-type-sm cos-text-muted mt-1">
                Select your college below to open its sign-in page.
              </p>
            </div>
            {!loading && !err && (
              <span className="cos-type-xs font-mono-code cos-text-muted cos-tabular">
                {tenants.length} {tenants.length === 1 ? 'institution' : 'institutions'}
              </span>
            )}
          </div>

          {loading ? (
            <div className="border-y cos-border divide-y cos-border">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 animate-pulse cos-surface-muted my-1 rounded" />
              ))}
            </div>
          ) : err ? (
            <div role="alert" className="p-4 rounded-md border cos-alert-danger cos-type-sm">
              Failed to load institutions: {err}
            </div>
          ) : tenants.length === 0 ? (
            <div className="py-10 border-y cos-border text-center cos-text-muted cos-type-sm">
              No colleges registered yet. Click <strong>Register College</strong> above or onboard an institution from the Super Admin panel.
            </div>
          ) : (
            <div className="cos-card overflow-hidden divide-y cos-border">
              {tenants.map((t) => {
                const isSuspended = t.status !== 'active';
                const rowContent = (
                  <>
                    <div className="flex items-center gap-3.5 min-w-0">
                      <BrandMark tenant={t} size="md" />
                      <div className="min-w-0">
                        <div className="font-display font-semibold cos-type-base cos-text truncate">
                          {t.name}
                        </div>
                        <div className="cos-type-xs cos-text-muted flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{t.short_name}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-code">/{t.slug}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 cos-type-xs font-semibold">
                      {isSuspended ? (
                        <span className="cos-text-muted">Portal suspended</span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5"
                          style={{ color: t.palette.primary }}
                        >
                          Sign in
                          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      )}
                    </div>
                  </>
                );

                return isSuspended ? (
                  <div
                    key={t.id}
                    aria-disabled="true"
                    className="px-4 sm:px-5 py-4 flex items-center justify-between gap-4 opacity-60 cursor-not-allowed"
                    style={{ borderLeft: `3px solid ${t.palette.primary}` }}
                  >
                    {rowContent}
                  </div>
                ) : (
                  <Link
                    key={t.id}
                    to={`/${t.slug}/login`}
                    className="group px-4 sm:px-5 py-4 flex items-center justify-between gap-4 hover:cos-surface-muted transition"
                    style={{ borderLeft: `3px solid ${t.palette.primary}` }}
                  >
                    {rowContent}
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
        <p className="cos-type-xs cos-text-muted">
          Submit your institution details. The Platform Super Admin will review your request and send onboarding confirmation.
        </p>
        {reqMsg && (
          <div
            role={reqMsg.type === 'err' ? 'alert' : 'status'}
            aria-live={reqMsg.type === 'err' ? 'assertive' : 'polite'}
            className={`p-3 rounded-md border cos-type-xs ${reqMsg.type === 'ok' ? 'cos-alert-success' : 'cos-alert-danger'}`}
          >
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
              tagline: 'Unified Campus Portal',
              layout_preset: 'classic_academic',
              font_pairing: 'merriweather_source',
              requester_name: '',
              requester_email: '',
              notes: '',
              website: '',
            });
          }}
          className="space-y-3"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="req-college-name" className="cos-type-xs font-semibold">
                College Full Name
              </label>
              <input
                id="req-college-name"
                required
                placeholder="e.g. St. Aurelius College"
                value={reqForm.college_name}
                onChange={(e) => setReqForm({ ...reqForm, college_name: e.target.value })}
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="req-college-slug" className="cos-type-xs font-semibold">
                Portal URL Slug
              </label>
              <input
                id="req-college-slug"
                required
                placeholder="e.g. st-aurelius"
                value={reqForm.slug}
                onChange={(e) => setReqForm({ ...reqForm, slug: e.target.value.toLowerCase() })}
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm font-mono-code"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="req-college-short" className="cos-type-xs font-semibold">
                Short Name
              </label>
              <input
                id="req-college-short"
                required
                placeholder="e.g. AURELIUS"
                value={reqForm.short_name}
                onChange={(e) => setReqForm({ ...reqForm, short_name: e.target.value })}
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="req-college-preset" className="cos-type-xs font-semibold">
                Portal Layout
              </label>
              <select
                id="req-college-preset"
                value={reqForm.layout_preset}
                onChange={(e) =>
                  setReqForm({
                    ...reqForm,
                    layout_preset: e.target.value as
                      | 'modern_dark'
                      | 'classic_academic'
                      | 'minimalist_light'
                      | 'edtech_pw',
                  })
                }
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm"
              >
                <option value="classic_academic">Classic Academic</option>
                <option value="minimalist_light">Minimalist Paper</option>
                <option value="modern_dark">Evening Archive</option>
                <option value="edtech_pw">Study Desk</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="req-requester-name" className="cos-type-xs font-semibold">
                Your Name
              </label>
              <input
                id="req-requester-name"
                required
                placeholder="Full name"
                value={reqForm.requester_name}
                onChange={(e) => setReqForm({ ...reqForm, requester_name: e.target.value })}
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="req-requester-email" className="cos-type-xs font-semibold">
                Admin Email
              </label>
              <input
                id="req-requester-email"
                required
                type="email"
                placeholder="admin@college.edu"
                value={reqForm.requester_email}
                onChange={(e) => setReqForm({ ...reqForm, requester_email: e.target.value })}
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm"
              />
            </div>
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
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="req-notes" className="cos-type-xs font-semibold">
                Notes (Optional)
              </label>
              <textarea
                id="req-notes"
                rows={2}
                placeholder="Optional notes for the administrator"
                value={reqForm.notes}
                onChange={(e) => setReqForm({ ...reqForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-md border cos-border cos-surface-muted cos-type-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowRequestModal(false)}
              className="px-4 py-2 rounded-md border cos-border cos-type-xs font-medium cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={reqSubmitting}
              className="px-4 py-2 rounded-md cos-primary-bg cos-type-xs font-semibold cursor-pointer"
            >
              {reqSubmitting ? 'Submitting…' : 'Submit Request'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
