import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import { PasswordUpdateSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';

export const SetNewPasswordPage: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { role, profile, refreshUser, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);

    const parsed = PasswordUpdateSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setErrMsg(parsed.error.issues[0]?.message ?? 'Invalid password input');
      return;
    }

    setSubmitting(true);
    const { data: fnData, error: fnErr } = await supabase.functions.invoke('complete-password-change', {
      body: { new_password: parsed.data.password },
    });
    if (fnErr || fnData?.error) {
      let msg = fnData?.error ?? fnErr?.message ?? 'Unable to update password.';
      const ctx = (fnErr as { context?: { json?: () => Promise<{ error?: string }> } } | null)?.context;
      if (!fnData?.error && ctx && typeof ctx.json === 'function') {
        try {
          const errBody = await ctx.json();
          if (errBody?.error) msg = errBody.error;
        } catch {
          // ignore parse failure
        }
      }
      setSubmitting(false);
      setErrMsg(msg);
      return;
    }

    await supabase.auth.refreshSession();
    await refreshUser();
    setSubmitting(false);

    if (role === 'super_admin') {
      navigate('/platform-admin', { replace: true });
      return;
    }

    const basePrefix = tenant
      ? location.pathname.startsWith('/c/')
        ? `/c/${tenant.slug}`
        : `/${tenant.slug}`
      : '';
    const home = role === 'student' ? 'student' : role === 'faculty' ? 'faculty' : 'admin';
    navigate(`${basePrefix}/${home}`, { replace: true });
  };

  return (
    <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
      <div className="max-w-md w-full cos-card p-7 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl cos-badge-warning border cos-border flex items-center justify-center shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold">Set Your New Password</h1>
              <p className="text-xs cos-text-muted">
                {profile?.email ? `${profile.email} • ` : ''}Password update required on first sign-in
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border cos-border cos-surface-muted hover:opacity-90 cursor-pointer shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>

        <p className="text-xs cos-text-muted leading-relaxed">
          For security, you must replace your temporary password with a permanent password (minimum 10 characters) before accessing the portal.
        </p>

        {errMsg && (
          <div role="alert" className="p-3 rounded-xl border cos-alert-danger text-xs font-medium">{errMsg}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="first-login-new-password" className="text-xs font-semibold">
              New Password
            </label>
            <input
              id="first-login-new-password"
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              aria-describedby="first-login-password-hint"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 10 characters"
              className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
            />
            <p id="first-login-password-hint" className="text-[11px] cos-text-muted">
              Minimum 10 characters, up to 72 characters.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="first-login-confirm-password" className="text-xs font-semibold">
              Confirm New Password
            </label>
            <input
              id="first-login-confirm-password"
              type="password"
              required
              minLength={10}
              autoComplete="new-password"
              aria-describedby="first-login-confirm-hint"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
            />
            <p id="first-login-confirm-hint" className="text-[11px] cos-text-muted">
              Must match your new password.
            </p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-xl cos-primary-bg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" />
            {submitting ? 'Saving Password…' : 'Set Password & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
};
