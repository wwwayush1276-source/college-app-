import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAITelemetry } from '../context/AITelemetryContext';
import { ForgotPasswordSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { applyTenantTheme } from '../theme/applyTheme';
import { AIInspectorTrigger } from '../components/AIInspectorDrawer';

export const SuperAdminLoginPage: React.FC = () => {
  const { signInSuperAdmin } = useAuth();
  const { judgeMode } = useAITelemetry();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotDoneMsg, setForgotDoneMsg] = useState<string | null>(null);
  const [forgotErrMsg, setForgotErrMsg] = useState<string | null>(null);

  const navSuccessMsg = (location.state as { message?: string } | null)?.message ?? null;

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

  return (
    <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
      <div className="max-w-md w-full space-y-6">
        <div className="flex items-center justify-between gap-2">
          <Link to="/" className="inline-flex items-center gap-2 text-xs cos-text-muted hover:cos-text">
            <ArrowLeft className="h-4 w-4" /> Back to College Selector
          </Link>
          {judgeMode && <AIInspectorTrigger compact />}
        </div>

        <div className="cos-card p-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-md cos-surface-muted border cos-border flex items-center justify-center">
              <ShieldCheck className="h-5 w-5 cos-primary-text" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold">Platform Super Admin</h1>
              <p className="text-xs cos-text-muted">Institution Operations &amp; Access Governance</p>
            </div>
          </div>

          <div id="superadmin-privacy-hint" className="py-2.5 border-y cos-border text-xs cos-text-muted flex items-start gap-2">
            <Lock className="h-4 w-4 cos-text-muted shrink-0 mt-0.5" />
            <span>
              Super Admins manage institutions and access logs without access to individual student records, grades, or fee ledgers.
            </span>
          </div>

          {navSuccessMsg && (
            <div role="status" aria-live="polite" className="p-3 rounded-xl border cos-alert-success text-xs font-medium">
              {navSuccessMsg}
            </div>
          )}

          {error && (
            <div role="alert" className="p-3 rounded-xl border cos-alert-danger text-xs">
              {error}
            </div>
          )}

          {!showForgot ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="superadmin-login-email" className="text-xs font-semibold">Operator Email</label>
                <input
                  id="superadmin-login-email"
                  type="email"
                  required
                  aria-describedby="superadmin-email-hint"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="superadmin@campusos.dev"
                  className="w-full px-3.5 py-2.5 rounded-xl cos-surface-muted border cos-border text-sm cos-text"
                />
                <p id="superadmin-email-hint" className="text-[11px] cos-text-muted">
                  Requires a verified Platform Super Admin account.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="superadmin-login-password" className="text-xs font-semibold">Password</label>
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
                  id="superadmin-login-password"
                  type="password"
                  required
                  aria-describedby="superadmin-privacy-hint"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl cos-surface-muted border cos-border text-sm cos-text"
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
          ) : (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p id="superadmin-forgot-hint" className="text-xs cos-text-muted">
                Enter your operator email address to receive a password reset link.
              </p>
              {forgotErrMsg && (
                <div role="alert" className="p-3 rounded-xl border cos-alert-danger text-xs font-medium">{forgotErrMsg}</div>
              )}
              {forgotDoneMsg && (
                <div role="status" aria-live="polite" className="p-3 rounded-xl border cos-alert-success text-xs font-medium">{forgotDoneMsg}</div>
              )}
              <div className="space-y-1.5">
                <label htmlFor="superadmin-forgot-email" className="text-xs font-semibold">Operator Email</label>
                <input
                  id="superadmin-forgot-email"
                  type="email"
                  required
                  aria-describedby="superadmin-forgot-hint"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="superadmin@campusos.dev"
                  className="w-full px-3.5 py-2.5 rounded-xl cos-surface-muted border cos-border text-sm cos-text"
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
      </div>
    </div>
  );
};
