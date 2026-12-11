import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Building2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import { BrandMark } from '../components/BrandMark';
import { supabase } from '../lib/supabase';
import { LAYOUT_PRESETS } from '../theme/presets';
import { normalizeCollegeBranding, type CollegeRow, type TenantBranding } from '../types/domain';

interface DemoAccount {
  label: string;
  role: string;
  email: string;
  password: string;
}

const DEMO_ACCOUNTS_BY_SLUG: Record<string, DemoAccount[]> = {
  'aether-tech': [
    { label: 'Demo Student', role: 'Rohan Mehta (AIT-2026-00001)', email: 'student@aether.edu', password: 'CampusOS2026!' },
    { label: 'Demo Faculty', role: 'Prof. Elena Rostova', email: 'faculty@aether.edu', password: 'CampusOS2026!' },
    { label: 'Demo Admin', role: 'Dr. Marcus Chen', email: 'admin@aether.edu', password: 'CampusOS2026!' },
  ],
  'st-aurelius': [
    { label: 'Demo Student', role: 'Clara Montgomery (SAL-2026-00001)', email: 'student@aurelius.edu', password: 'CampusOS2026!' },
    { label: 'Demo Faculty', role: 'Prof. Julian Sterling', email: 'faculty@aurelius.edu', password: 'CampusOS2026!' },
    { label: 'Demo Admin', role: 'Dean Eleanor Whitmore', email: 'admin@aurelius.edu', password: 'CampusOS2026!' },
  ],
  'nordic-design': [
    { label: 'Demo Student', role: 'Soren Lindholm (NDU-2026-00001)', email: 'student@nordic.edu', password: 'CampusOS2026!' },
    { label: 'Demo Faculty', role: 'Prof. Henrik Solberg', email: 'faculty@nordic.edu', password: 'CampusOS2026!' },
    { label: 'Demo Admin', role: 'Freja Lindqvist', email: 'admin@nordic.edu', password: 'CampusOS2026!' },
  ],
};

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
  const demoAccounts = DEMO_ACCOUNTS_BY_SLUG[tenant.slug] ?? [];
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

  const quickLogin = async (acct: DemoAccount) => {
    setEmail(acct.email);
    setPassword(acct.password);
    setSubmitting(true);
    setErrorMsg(null);
    const { error, role } = await signInToCollege(acct.email, acct.password, tenant);
    setSubmitting(false);
    if (error) {
      setErrorMsg(error);
      return;
    }
    navigate(`${makeBase(tenant.slug)}/${roleTargetPath(role)}`);
  };

  const otherCollegeDemoEmail =
    tenant.slug === 'aether-tech' ? 'student@aurelius.edu' : 'student@aether.edu';

  const collegeSwitcher = colleges.length > 0 && (
    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl cos-card text-xs">
      <Building2 className="h-3.5 w-3.5 cos-primary-text shrink-0" />
      <label htmlFor="college-selector" className="cos-text-muted font-semibold whitespace-nowrap">
        Select Your College
      </label>
      <select
        id="college-selector"
        value={tenant.slug}
        onChange={(e) => {
          setErrorMsg(null);
          navigate(`${makeBase(e.target.value)}/login`);
        }}
        className="cos-surface-muted cos-text rounded-lg px-2 py-1 text-xs font-semibold border cos-border outline-none cursor-pointer"
      >
        {colleges.map((c) => (
          <option key={c.id} value={c.slug}>
            {c.name} ({LAYOUT_PRESETS[c.layout_preset].label})
          </option>
        ))}
      </select>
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

      {errorMsg && (
        <div className="p-3.5 rounded-xl border cos-alert-danger text-xs font-medium flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Institutional Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={`you@${tenant.slug}.edu`}
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm outline-none focus:ring-2"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold">Password</label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm outline-none focus:ring-2"
          />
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

      {demoAccounts.length > 0 && (
        <div className="pt-4 border-t cos-border space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold cos-text-muted">
            <Sparkles className="h-3.5 w-3.5 cos-primary-text" />
            Judge Demo Personas (Real Auth Sessions)
          </div>
          <div className="grid gap-2">
            {demoAccounts.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={submitting}
                onClick={() => quickLogin(acct)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted hover:opacity-90 text-left transition cursor-pointer"
              >
                <div>
                  <div className="text-xs font-bold">{acct.label}</div>
                  <div className="text-[11px] cos-text-muted">{acct.role}</div>
                </div>
                <div className="inline-flex items-center gap-1 text-[11px] font-mono-code cos-primary-text">
                  <UserCheck className="h-3.5 w-3.5" /> Sign in
                </div>
              </button>
            ))}
          </div>
        </div>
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
          className="border-b-4"
          style={{
            backgroundColor: tenant.palette.primary,
            borderColor: tenant.palette.secondary,
            color: '#ffffff',
          }}
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <BrandMark tenant={tenant} size="md" />
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-white">{tenant.name}</h1>
                <p className="text-xs text-white/85">{tenant.tagline}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link to="/" className="text-xs px-3 py-1.5 rounded bg-white/15 text-white hover:bg-white/25">
                All Colleges
              </Link>
              <span className="text-xs px-3 py-1.5 rounded bg-black/25 text-white font-semibold">
                Preset: {presetCfg.label}
              </span>
            </div>
          </div>
        </header>

        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 pt-5 flex flex-wrap items-center justify-between gap-3">
          {collegeSwitcher}
          <button
            type="button"
            onClick={() => {
              setEmail(otherCollegeDemoEmail);
              setPassword('CampusOS2026!');
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border cos-border cos-surface hover:cos-surface-muted transition cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5 cos-warning-text" />
            Test Cross-Tenant Trap ({otherCollegeDemoEmail})
          </button>
        </div>

        <main className="flex-1 max-w-xl w-full mx-auto px-4 py-8 flex flex-col justify-center">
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
        <div className="max-w-2xl w-full mx-auto flex flex-wrap items-center justify-center gap-2.5 cos-surface border cos-border rounded-full px-4 py-2 shadow-md">
          <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium cos-text-muted hover:cos-text">
            <ArrowLeft className="h-3.5 w-3.5" /> Directory
          </Link>
          <span className="cos-text-muted">•</span>
          {collegeSwitcher}
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full cos-badge-info">
            {presetCfg.label}
          </span>
        </div>

        <main className="max-w-md w-full mx-auto my-8 space-y-5">
          <div className="cos-card p-5 flex items-center gap-4">
            <BrandMark tenant={tenant} size="md" />
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-widest font-semibold cos-primary-text">
                {tenant.short_name}
              </div>
              <h1 className="font-display text-xl font-bold truncate">{tenant.name}</h1>
              <p className="text-xs cos-text-muted truncate">{tenant.tagline}</p>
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
                setPassword('CampusOS2026!');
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
                setPassword('CampusOS2026!');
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
