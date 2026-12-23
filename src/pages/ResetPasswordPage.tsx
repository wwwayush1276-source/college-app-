import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, KeyRound, Lock, RefreshCw } from 'lucide-react';
import { PasswordUpdateSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { applyTenantTheme } from '../theme/applyTheme';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    applyTenantTheme(null);
    let mounted = true;

    const hash = window.location.hash;
    const search = window.location.search;
    const hasAuthError = hash.includes('error=') || search.includes('error=');
    const hasRecoveryParams =
      hash.includes('type=recovery') || hash.includes('access_token=') || search.includes('code=');

    if (hasAuthError) {
      setHasSession(false);
      setChecking(false);
      return;
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && nextSession) {
        setHasSession(true);
        setChecking(false);
      }
    });

    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data.session) {
        setHasSession(true);
        setChecking(false);
      } else if (hasRecoveryParams) {
        // Wait briefly for Supabase URL token/code exchange before treating as expired
        fallbackTimer = setTimeout(async () => {
          const { data: retry } = await supabase.auth.getSession();
          if (!mounted) return;
          setHasSession(Boolean(retry.session));
          setChecking(false);
        }, 2000);
      } else {
        setHasSession(false);
        setChecking(false);
      }
    });

    return () => {
      mounted = false;
      if (fallbackTimer) clearTimeout(fallbackTimer);
      sub.subscription.unsubscribe();
    };
  }, []);

  const resolveLoginDestination = async (): Promise<string> => {
    const { data: userData } = await supabase.auth.getUser();
    const u = userData.user;
    const appMeta = (u?.app_metadata ?? {}) as Record<string, unknown>;
    const role = appMeta.role as string | undefined;

    if (role === 'super_admin') {
      return '/platform-admin/login';
    }

    const collegeId = (appMeta.college_id ?? appMeta.tenant_id) as string | undefined;
    if (collegeId) {
      const { data: col } = await supabase
        .from('colleges')
        .select('slug')
        .eq('id', collegeId)
        .maybeSingle();
      if (col?.slug) {
        return `/${col.slug}/login`;
      }
    }

    try {
      const lastSlug = sessionStorage.getItem('cos_last_slug');
      if (lastSlug) return `/${lastSlug}/login`;
    } catch {
      // ignore storage errors
    }
    return '/';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);

    const parsed = PasswordUpdateSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setErrMsg(parsed.error.issues[0]?.message ?? 'Invalid password');
      return;
    }

    setSubmitting(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const needsFlagClear = Boolean(sessionData.session?.user?.app_metadata?.must_change_password);

    if (needsFlagClear) {
      const { data: clrData, error: clrErr } = await supabase.functions.invoke('complete-password-change', {
        body: { new_password: parsed.data.password },
      });
      if (clrErr || clrData?.error) {
        let msg = clrData?.error ?? clrErr?.message ?? 'Unable to update password.';
        const ctx = (clrErr as { context?: { json?: () => Promise<{ error?: string }> } } | null)?.context;
        if (!clrData?.error && ctx && typeof ctx.json === 'function') {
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
    } else {
      const { error } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });

      if (error) {
        setSubmitting(false);
        setErrMsg(error.message);
        return;
      }
    }

    const destination = await resolveLoginDestination();
    await supabase.auth.signOut();
    setSubmitting(false);

    navigate(destination, {
      replace: true,
      state: { message: 'Password updated successfully. Please sign in with your new password.' },
    });
  };

  if (checking) {
    return (
      <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
        <div className="cos-card p-8 flex flex-col items-center gap-3 text-center max-w-sm w-full">
          <RefreshCw className="h-7 w-7 animate-spin cos-primary-text" />
          <div className="font-display font-semibold">Verifying Reset Link…</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen cos-bg cos-text flex items-center justify-center p-6">
      <div className="max-w-md w-full space-y-5">
        <Link to="/" className="inline-flex items-center gap-2 text-xs cos-text-muted hover:cos-text">
          <ArrowLeft className="h-4 w-4" /> Back to CampusOS Home
        </Link>

        {!hasSession ? (
          <div className="cos-card p-7 space-y-4 text-center">
            <AlertTriangle className="h-10 w-10 cos-warning-text mx-auto" />
            <h1 className="font-display text-xl font-bold">Reset Link Expired</h1>
            <p className="text-sm cos-text-muted">
              This password reset link is invalid or has expired. Please request a new one from your login page.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Link
                to="/"
                className="inline-flex items-center justify-center px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold"
              >
                College Login Directory
              </Link>
              <Link
                to="/platform-admin/login"
                className="inline-flex items-center justify-center px-4 py-2 rounded-xl border cos-border cos-surface-muted text-xs font-semibold"
              >
                Super Admin Login
              </Link>
            </div>
          </div>
        ) : (
          <div className="cos-card p-7 space-y-5">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl cos-surface-muted border cos-border flex items-center justify-center">
                <Lock className="h-5 w-5 cos-primary-text" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold">Reset Your Password</h1>
                <p className="text-xs cos-text-muted">Choose a new password (minimum 10 characters)</p>
              </div>
            </div>

            {errMsg && (
              <div role="alert" className="p-3 rounded-xl border cos-alert-danger text-xs font-medium">{errMsg}</div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="reset-new-password" className="text-xs font-semibold">
                  New Password
                </label>
                <input
                  id="reset-new-password"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  aria-describedby="reset-password-hint"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 10 characters"
                  className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
                />
                <p id="reset-password-hint" className="text-[11px] cos-text-muted">
                  Minimum 10 characters, up to 72 characters.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reset-confirm-password" className="text-xs font-semibold">
                  Confirm New Password
                </label>
                <input
                  id="reset-confirm-password"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  aria-describedby="reset-confirm-hint"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
                />
                <p id="reset-confirm-hint" className="text-[11px] cos-text-muted">
                  Re-enter the same password to confirm.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl cos-primary-bg text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Updating Password…' : 'Save New Password'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
