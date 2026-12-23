import React, { useId, useState } from 'react';
import { Check, KeyRound, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ChangePasswordWithCurrentSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';

export const ChangePasswordCard: React.FC<{
  title?: string;
  description?: string;
  embedded?: boolean;
}> = ({
  title = 'Change Password',
  description = 'Verify your current password and enter a new password (minimum 10 characters).',
  embedded = false,
}) => {
  const { session, user, mustChangePassword, refreshUser } = useAuth();
  const idPrefix = useId();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setOkMsg(null);

    if (!session || !user || !user.email) {
      setErrMsg('An active authenticated session is required to change your password.');
      return;
    }

    const parsed = ChangePasswordWithCurrentSchema.safeParse({
      currentPassword,
      password,
      confirmPassword,
    });
    if (!parsed.success) {
      setErrMsg(parsed.error.issues[0]?.message ?? 'Invalid password input');
      return;
    }

    setSaving(true);
    const { error: verifyErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.currentPassword,
    });

    if (verifyErr) {
      setSaving(false);
      setErrMsg('Current password is incorrect.');
      return;
    }

    if (mustChangePassword) {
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
        setSaving(false);
        setErrMsg(msg);
        return;
      }
      await supabase.auth.refreshSession();
      await refreshUser();
    } else {
      const { error } = await supabase.auth.updateUser({
        password: parsed.data.password,
      });
      if (error) {
        setSaving(false);
        setErrMsg(error.message);
        return;
      }
    }
    setSaving(false);
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setOkMsg('Password updated successfully.');
  };

  return (
    <section className={embedded ? 'space-y-4' : 'cos-card p-6 space-y-4'}>
      {!embedded && (
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg flex items-center gap-2">
              <KeyRound className="h-5 w-5 cos-primary-text shrink-0" />
              {title}
            </h2>
            <p className="text-xs cos-text-muted mt-1">{description}</p>
          </div>
          <Lock className="h-4 w-4 cos-text-muted shrink-0 mt-1" />
        </div>
      )}

      {embedded && <p className="text-xs cos-text-muted">{description}</p>}

      {errMsg && (
        <div role="alert" className="p-3 rounded-xl border cos-alert-danger text-xs font-medium">{errMsg}</div>
      )}
      {okMsg && (
        <div role="status" aria-live="polite" className="p-3 rounded-xl border cos-alert-success text-xs font-medium flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" /> {okMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4 items-start">
        <div className="sm:col-span-2 space-y-1.5">
          <label htmlFor={`${idPrefix}-current-password`} className="text-xs font-semibold">
            Current Password
          </label>
          <input
            id={`${idPrefix}-current-password`}
            type="password"
            required
            autoComplete="current-password"
            aria-describedby={`${idPrefix}-current-hint`}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Enter your current password"
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
          />
          <p id={`${idPrefix}-current-hint`} className="text-[11px] cos-text-muted">
            Required to verify your identity before updating your password.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${idPrefix}-new-password`} className="text-xs font-semibold">
            New Password
          </label>
          <input
            id={`${idPrefix}-new-password`}
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            aria-describedby={`${idPrefix}-new-hint`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 10 characters"
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
          />
          <p id={`${idPrefix}-new-hint`} className="text-[11px] cos-text-muted">
            Minimum 10 characters and different from your current password.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${idPrefix}-confirm-password`} className="text-xs font-semibold">
            Confirm New Password
          </label>
          <input
            id={`${idPrefix}-confirm-password`}
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            aria-describedby={`${idPrefix}-confirm-hint`}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
          />
          <p id={`${idPrefix}-confirm-hint`} className="text-[11px] cos-text-muted">
            Must match your new password above.
          </p>
        </div>

        <div className="sm:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={saving || !session}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {saving ? 'Updating Password…' : 'Update Password'}
          </button>
        </div>
      </form>
    </section>
  );
};
