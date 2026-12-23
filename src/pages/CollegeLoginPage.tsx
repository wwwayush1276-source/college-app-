import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  Check,
  ChevronDown,
  KeyRound,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import { AIInspectorTrigger } from '../components/AIInspectorDrawer';
import { BrandMark } from '../components/BrandMark';
import { ForgotPasswordSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { LAYOUT_PRESETS } from '../theme/presets';
import { normalizeCollegeBranding, type CollegeRow, type TenantBranding } from '../types/domain';

function roleTargetPath(role: string | null | undefined): string {
  if (role === 'student') return 'student';
  if (role === 'faculty') return 'faculty';
  if (role === 'college_admin') return 'admin';
  return 'dashboard';
}

export const CollegeLoginPage: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { signInToCollege } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [colleges, setColleges] = useState<TenantBranding[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotDoneMsg, setForgotDoneMsg] = useState<string | null>(null);
  const [forgotErrMsg, setForgotErrMsg] = useState<string | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherQuery, setSwitcherQuery] = useState('');
  const switcherRef = useRef<HTMLDivElement | null>(null);

  const navSuccessMsg = (location.state as { message?: string } | null)?.message ?? null;

  useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwitcherOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [switcherOpen]);

  useEffect(() => {
    supabase.rpc('list_public_colleges').then(({ data }) => {
      if (data) {
        setColleges(((data as CollegeRow[]) ?? []).map(normalizeCollegeBranding));
      }
    });
  }, []);

  if (!tenant) return null;

  const isCPrefix = location.pathname.startsWith('/c/');
  const makeBase = (slug: string) => (isCPrefix ? `/c/${slug}` : `/${slug}`);
  const presetCfg = LAYOUT_PRESETS[tenant.layout_preset];

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    const { error, role } = await signInToCollege(email, password, tenant);
    setSubmitting(false);

    if (error) {
      setErrorMsg(error);
      return;
    }

    navigate(`${makeBase(tenant.slug)}/${roleTargetPath(role)}`);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotErrMsg(null);
    setForgotDoneMsg(null);
    const parsed = ForgotPasswordSchema.safeParse({ email: forgotEmail });
    if (!parsed.success) {
      setForgotErrMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email address');
      return;
    }
    setForgotSending(true);
    await supabase.auth.resetPasswordForEmail(parsed.data.email.toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setForgotSending(false);
    setForgotDoneMsg('If that email exists, a reset link has been sent.');
  };

  const otherCollege = colleges.find((c) => c.slug !== tenant.slug);
  const otherCollegeDemoEmail = otherCollege
    ? `user@${otherCollege.slug}.edu`
    : 'user@other-college.edu';

  const filteredColleges = colleges.filter((c) => {
    const q = switcherQuery.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);
  });

  const collegeSwitcher = colleges.length > 0 && (
    <div ref={switcherRef} className="relative max-w-full min-w-0">
      <button
        id="college-selector"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={switcherOpen}
        aria-label="Select Your College"
        onClick={() => {
          setSwitcherQuery('');
          setSwitcherOpen((v) => !v);
        }}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl cos-card text-xs max-w-full text-left cursor-pointer hover:opacity-95 transition"
      >
        <Building2 className="h-3.5 w-3.5 cos-primary-text shrink-0" />
        <span className="font-semibold whitespace-normal break-words leading-snug">
          {tenant.name}
        </span>
        <span className="hidden sm:inline text-[10px] px-2 py-0.5 rounded-full cos-surface-muted cos-text-muted shrink-0">
          {presetCfg.label}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 cos-text-muted shrink-0 transition-transform ${switcherOpen ? 'rotate-180' : ''}`} />
      </button>

      {switcherOpen && (
        <div
          role="listbox"
          aria-label="Institutions"
          className="absolute left-0 mt-2 w-72 sm:w-96 max-w-[calc(100vw-2rem)] cos-card shadow-xl p-2 z-40 space-y-1.5"
        >
          {colleges.length > 3 && (
            <div className="relative">
              <label htmlFor="college-switcher-search" className="sr-only">
                Filter institutions
              </label>
              <Search className="h-3.5 w-3.5 cos-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                id="college-switcher-search"
                type="text"
                aria-describedby="college-switcher-hint"
                value={switcherQuery}
                onChange={(e) => setSwitcherQuery(e.target.value)}
                placeholder="Search college or slug…"
                className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border cos-border cos-surface-muted cos-text text-xs"
              />
              <span id="college-switcher-hint" className="sr-only">
                Filter available college portals by name or URL slug.
              </span>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto space-y-1">
            {filteredColleges.map((c) => {
              const selected = c.slug === tenant.slug;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setErrorMsg(null);
                    setSwitcherOpen(false);
                    navigate(`${makeBase(c.slug)}/login`);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-start justify-between gap-2 cursor-pointer transition ${
                    selected ? 'cos-surface-muted border cos-border' : 'hover:cos-surface-muted'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-semibold whitespace-normal break-words leading-snug">
                      {c.name}
                    </div>
                    <div className="text-[11px] cos-text-muted font-mono-code">
                      /{c.slug} • {LAYOUT_PRESETS[c.layout_preset].label}
                    </div>
                  </div>
                  {selected && <Check className="h-3.5 w-3.5 cos-primary-text shrink-0 mt-0.5" />}
                </button>
              );
            })}
            {filteredColleges.length === 0 && (
              <div className="px-3 py-2 text-xs cos-text-muted">No matching institutions.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const loginFormCard = (
    <div className="cos-card p-6 sm:p-8 space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold">Sign in to {tenant.short_name}</h2>
        <p className="text-xs cos-text-muted mt-1">
          Authenticated via Supabase Auth with strict RBAC & Row-Level Security
        </p>
      </div>

      {navSuccessMsg && (
        <div role="status" aria-live="polite" className="p-3.5 rounded-xl border cos-alert-success text-xs font-medium">
          {navSuccessMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="p-3.5 rounded-xl border cos-alert-danger text-xs font-medium flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {!showForgot ? (
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="college-login-email" className="text-xs font-semibold">Institutional Email</label>
            <input
              id="college-login-email"
              type="email"
              required
              aria-describedby="college-login-email-hint"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`you@${tenant.slug}.edu`}
              className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm focus:ring-2"
            />
            <p id="college-login-email-hint" className="text-[11px] cos-text-muted">
              Sign in with the email provisioned for {tenant.short_name}.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="college-login-password" className="text-xs font-semibold">Password</label>
              <button
                type="button"
                onClick={() => {
                  setForgotEmail(email);
                  setForgotErrMsg(null);
                  setForgotDoneMsg(null);
                  setShowForgot(true);
                }}
                className="text-xs font-medium cos-primary-text hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <input
              id="college-login-password"
              type="password"
              required
              aria-describedby="college-login-password-hint"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm focus:ring-2"
            />
            <p id="college-login-password-hint" className="text-[11px] cos-text-muted">
              First-time college admins will be prompted to set a permanent password after signing in.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl cos-primary-bg font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 transition cursor-pointer"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? 'Verifying Tenant & Role…' : 'Sign In'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleForgotPassword} className="space-y-4">
          <p id="college-forgot-hint" className="text-xs cos-text-muted">
            Enter your registered email address to receive a password reset link.
          </p>
          {forgotErrMsg && (
            <div role="alert" className="p-3 rounded-xl border cos-alert-danger text-xs font-medium">{forgotErrMsg}</div>
          )}
          {forgotDoneMsg && (
            <div role="status" aria-live="polite" className="p-3 rounded-xl border cos-alert-success text-xs font-medium">{forgotDoneMsg}</div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="college-forgot-email" className="text-xs font-semibold">Institutional Email</label>
            <input
              id="college-forgot-email"
              type="email"
              required
              aria-describedby="college-forgot-hint"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder={`you@${tenant.slug}.edu`}
              className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm focus:ring-2"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowForgot(false)}
              className="px-3.5 py-2 rounded-xl border cos-border text-xs font-medium cursor-pointer"
            >
              Back to Sign In
            </button>
            <button
              type="submit"
              disabled={forgotSending}
              className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {forgotSending ? 'Sending…' : 'Send Reset Link'}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  // =========================================================================
  // PRESET B LOGIN: CLASSIC ACADEMIC (Top Horizontal Banner + Centered Serif Card)
  // =========================================================================
  if (tenant.layout_preset === 'classic_academic') {
    return (
      <div className="min-h-screen cos-bg cos-text flex flex-col" data-login-preset="classic_academic">
        <header
          className="border-b-4 cos-on-primary"
          style={{
            backgroundColor: tenant.palette.primary,
            borderColor: tenant.palette.secondary,
          }}
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <BrandMark tenant={tenant} size="md" />
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold">{tenant.name}</h1>
                <p className="text-xs opacity-85">{tenant.tagline}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link to="/" className="text-xs px-3 py-1.5 rounded cos-header-pill hover:opacity-90">
                All Colleges
              </Link>
              <span className="text-xs px-3 py-1.5 rounded cos-header-pill font-semibold">
                Preset: {presetCfg.label}
              </span>
              <AIInspectorTrigger variant="header-pill" compact />
            </div>
          </div>
        </header>

        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-5 flex flex-wrap items-center justify-between gap-3">
          {collegeSwitcher}
          <button
            type="button"
            onClick={() => {
              setEmail(otherCollegeDemoEmail);
              setPassword('');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border cos-border cos-surface hover:cos-surface-muted transition cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5 cos-warning-text" />
            Test Cross-Tenant Trap ({otherCollegeDemoEmail})
          </button>
        </div>

        <main className="flex-1 max-w-xl w-full mx-auto px-4 py-4 sm:py-8 flex flex-col justify-start sm:justify-center">
          {loginFormCard}
        </main>
      </div>
    );
  }

  // =========================================================================
  // PRESET C LOGIN: MINIMALIST MOBILE-FIRST (Floating Pill Header + Stacked Cards)
  // =========================================================================
  if (tenant.layout_preset === 'minimalist_light') {
    return (
      <div className="min-h-screen cos-bg cos-text flex flex-col justify-between p-4 sm:p-8" data-login-preset="minimalist_light">
        <div className="max-w-3xl w-full mx-auto flex flex-wrap items-center justify-center gap-2.5 cos-surface border cos-border rounded-2xl sm:rounded-full px-4 py-2 shadow-md">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium cos-text-muted hover:cos-text whitespace-nowrap">
            <ArrowLeft className="h-3.5 w-3.5" /> Directory
          </Link>
          <span className="hidden sm:inline cos-text-muted">•</span>
          {collegeSwitcher}
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full cos-badge-info whitespace-nowrap">
            {presetCfg.label}
          </span>
          <AIInspectorTrigger compact />
        </div>

        <main className="max-w-md w-full mx-auto my-8 space-y-5">
          <div className="cos-card p-5 flex items-center gap-4">
            <BrandMark tenant={tenant} size="md" />
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-widest font-semibold cos-primary-text">
                {tenant.short_name}
              </div>
              <h1 className="font-display text-lg sm:text-xl font-bold leading-snug">{tenant.name}</h1>
              <p className="text-xs cos-text-muted mt-0.5">{tenant.tagline}</p>
            </div>
          </div>

          {loginFormCard}

          <div className="cos-card p-4 flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 cos-text-muted">
              <Lock className="h-3.5 w-3.5 cos-secondary-text" /> Cross-tenant RLS active
            </span>
            <button
              type="button"
              onClick={() => {
                setEmail(otherCollegeDemoEmail);
                setPassword('');
              }}
              className="font-semibold cos-warning-text hover:underline cursor-pointer"
            >
              Test Trap ({otherCollegeDemoEmail})
            </button>
          </div>
        </main>

        <footer className="text-center text-[11px] cos-text-muted">
          CampusOS • Minimalist Mobile-First Preset
        </footer>
      </div>
    );
  }

  // =========================================================================
  // PRESET D LOGIN: PW LEARNING HUB (Clean Light Split Card Study Portal)
  // =========================================================================
  if (tenant.layout_preset === 'edtech_pw') {
    return (
      <div className="min-h-screen cos-bg cos-text flex flex-col justify-between p-4 sm:p-8" data-login-preset="edtech_pw">
        <div className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-medium cos-text-muted hover:cos-text transition"
          >
            <ArrowLeft className="h-4 w-4" /> All Institutions
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            {collegeSwitcher}
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl cos-surface border cos-border cos-primary-text">
              {presetCfg.label}
            </span>
            <AIInspectorTrigger compact />
          </div>
        </div>

        <main className="max-w-5xl w-full mx-auto grid lg:grid-cols-12 gap-6 my-8 items-center">
          <div className="lg:col-span-6 cos-card overflow-hidden">
            <div
              className="p-6 cos-on-primary flex items-center gap-4"
              style={{
                background: `linear-gradient(135deg, ${tenant.palette.primary}, ${tenant.palette.secondary})`,
              }}
            >
              <BrandMark tenant={tenant} size="lg" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-widest opacity-90">
                  {tenant.short_name} Study Hub
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold leading-snug">
                  {tenant.name}
                </h1>
              </div>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm cos-text-muted leading-relaxed">{tenant.tagline}</p>

              <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                <div className="p-3 rounded-xl cos-surface-muted border cos-border">
                  <div className="font-display font-bold cos-primary-text">Batches</div>
                  <div className="text-[11px] cos-text-muted mt-0.5">Courses &amp; Faculty</div>
                </div>
                <div className="p-3 rounded-xl cos-surface-muted border cos-border">
                  <div className="font-display font-bold cos-primary-text">75% Goal</div>
                  <div className="text-[11px] cos-text-muted mt-0.5">Early Warning</div>
                </div>
                <div className="p-3 rounded-xl cos-surface-muted border cos-border">
                  <div className="font-display font-bold cos-primary-text">Schedule</div>
                  <div className="text-[11px] cos-text-muted mt-0.5">Timetable &amp; Map</div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between text-xs border-t cos-border">
                <span className="inline-flex items-center gap-1.5 cos-text-muted">
                  <Lock className="h-3.5 w-3.5 cos-secondary-text" /> Tenant Isolation Active
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEmail(otherCollegeDemoEmail);
                    setPassword('');
                  }}
                  className="font-semibold cos-warning-text hover:underline cursor-pointer"
                >
                  Test Trap ({otherCollegeDemoEmail})
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">{loginFormCard}</div>
        </main>

        <footer className="max-w-5xl w-full mx-auto text-center text-[11px] cos-text-muted">
          CampusOS • PW Learning Hub Preset
        </footer>
      </div>
    );
  }

  // =========================================================================
  // PRESET A LOGIN: MODERN TECH (Dark Glassmorphic Split-Screen + Left Tech Rail)
  // =========================================================================
  return (
    <div className="min-h-screen cos-bg cos-text flex flex-col justify-between p-4 sm:p-8" data-login-preset="modern_dark">
      <div className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs font-medium cos-text-muted hover:cos-text transition"
        >
          <ArrowLeft className="h-4 w-4" /> All Institutions
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          {collegeSwitcher}
          <div className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-xl cos-card">
            <ShieldCheck className="h-3.5 w-3.5 cos-secondary-text" />
            <span>
              Preset: <strong>{presetCfg.label}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="max-w-5xl w-full mx-auto grid lg:grid-cols-12 gap-8 my-8 items-center">
        <div className="lg:col-span-6 cos-card p-6 sm:p-8 backdrop-blur-xl space-y-6">
          <div className="flex items-center gap-4">
            <BrandMark tenant={tenant} size="lg" />
            <div>
              <span className="text-xs font-semibold uppercase tracking-widest cos-primary-text">
                {tenant.short_name} Portal
              </span>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight">
                {tenant.name}
              </h1>
            </div>
          </div>

          <p className="text-base cos-text-muted leading-relaxed">{tenant.tagline}</p>

          <div className="p-4 rounded-xl cos-surface-muted border cos-border space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider cos-secondary-text">
              <Lock className="h-4 w-4" /> Multi-Tenant Isolation Active
            </div>
            <p className="text-xs cos-text-muted leading-relaxed">
              This portal binds your session JWT <code className="font-mono-code">app_metadata.college_id</code> to{' '}
              <code className="font-mono-code">{tenant.slug}</code>. Attempting to sign in with credentials from another college is automatically rejected and logged.
            </p>
            <button
              type="button"
              onClick={() => {
                setEmail(otherCollegeDemoEmail);
                setPassword('');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border cos-border cos-surface hover:opacity-90 transition cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5 cos-warning-text" />
              Test Cross-Tenant Trap ({otherCollegeDemoEmail})
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">{loginFormCard}</div>
      </div>

      <footer className="max-w-5xl w-full mx-auto text-center text-[11px] cos-text-muted">
        CampusOS Multi-Tenant White-Label Engine • Modern Tech Preset
      </footer>
    </div>
  );
};
