import React, { useId, useState } from 'react';
import { Check, KeyRound, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PasswordUpdateSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';

export const ChangePasswordCard: React.FC<{ title?: string; description?: string }> = ({
  title = 'Change Password',
  description = 'Update your account password. Minimum 10 characters required.',
}) => {
  const { session, user } = useAuth();
  const idPrefix = useId();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    setOkMsg(null);

    if (!session || !user) {
      setErrMsg('An active authenticated session is required to change your password.');
      return;
    }

    const parsed = PasswordUpdateSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setErrMsg(parsed.error.issues[0]?.message ?? 'Invalid password input');
      return;
    }

    setSaving(true);
    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });
    setSaving(false);

    if (error) {
      setErrMsg(error.message);
      return;
    }

    setPassword('');
    setConfirmPassword('');
    setOkMsg('Password updated successfully.');
  };

  return (
    <section className="cos-card p-6 space-y-4">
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

      {errMsg && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs font-medium">{errMsg}</div>
      )}
      {okMsg && (
        <div className="p-3 rounded-xl border cos-alert-success text-xs font-medium flex items-center gap-2">
          <Check className="h-4 w-4 shrink-0" /> {okMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4 items-end">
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
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 10 characters"
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm outline-none"
          />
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
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
            className="w-full px-3.5 py-2.5 rounded-xl border cos-border cos-surface-muted cos-text text-sm outline-none"
          />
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
