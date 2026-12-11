import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { applyTenantTheme } from '../theme/applyTheme';

export const SuperAdminLoginPage: React.FC = () => {
  const { signInSuperAdmin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    applyTenantTheme(null);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await signInSuperAdmin(email, password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/platform-admin');
  };

  const quickFillDemo = async () => {
    setEmail('superadmin@campusos.dev');
    setPassword('CampusOS2026!');
    setSubmitting(true);
    setError(null);
    const res = await signInSuperAdmin('superadmin@campusos.dev', 'CampusOS2026!');
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/platform-admin');
  };

  return (
    <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
      <div className="max-w-md w-full space-y-6">
        <Link to="/" className="inline-flex items-center gap-2 text-xs cos-text-muted hover:cos-text">
          <ArrowLeft className="h-4 w-4" /> Back to College Selector
        </Link>

        <div className="cos-card p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl cos-badge-success border cos-border flex items-center justify-center">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold">Platform Super Admin</h1>
              <p className="text-xs cos-text-muted">Tenant Operations & Security Governance</p>
            </div>
          </div>

          <div className="p-3 rounded-xl cos-surface-muted border cos-border text-xs cos-text-muted flex items-start gap-2">
            <Lock className="h-4 w-4 cos-secondary-text shrink-0 mt-0.5" />
            <span>
              Privacy Boundary Enforced: Super Admins manage colleges & platform logs, and are blocked by RLS from reading individual student PII, grades, or fee ledgers.
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-xl border cos-alert-danger text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Operator Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="superadmin@campusos.dev"
                className="w-full px-3.5 py-2.5 rounded-xl cos-surface-muted border cos-border text-sm cos-text outline-none"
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
                className="w-full px-3.5 py-2.5 rounded-xl cos-surface-muted border cos-border text-sm cos-text outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl cos-primary-bg text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <KeyRound className="h-4 w-4" />
              {submitting ? 'Authenticating…' : 'Sign In as Platform Operator'}
            </button>
          </form>

          <button
            type="button"
            disabled={submitting}
            onClick={quickFillDemo}
            className="w-full py-2.5 px-3 rounded-xl border cos-border cos-surface-muted hover:opacity-90 text-xs font-medium cos-text flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5 cos-secondary-text" />
            Demo Login: superadmin@campusos.dev
          </button>
        </div>
      </div>
    </div>
  );
};
