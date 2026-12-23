import React from 'react';
import { ShieldCheck, User } from 'lucide-react';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';

export const AccountSettingsPage: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { profile, role } = useAuth();

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <User className="h-6 w-6 cos-primary-text" /> Account &amp; Security Settings
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            Manage your personal account profile and authentication credentials
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold cos-badge-success border cos-border">
          <ShieldCheck className="h-3.5 w-3.5" />
          {role ? role.replace('_', ' ') : 'Authenticated'}
        </span>
      </div>

      <section aria-labelledby="account-profile-heading" className="cos-card p-6 space-y-3">
        <h2 id="account-profile-heading" className="font-display font-bold text-sm">
          Account Profile
        </h2>
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="cos-text-muted">Full Name</div>
            <div className="font-semibold text-sm mt-1">{profile?.full_name ?? '—'}</div>
          </div>
          <div>
            <div className="cos-text-muted">Email</div>
            <div className="font-mono-code text-sm mt-1">{profile?.email ?? '—'}</div>
          </div>
          <div>
            <div className="cos-text-muted">Institution</div>
            <div className="font-semibold text-sm mt-1">{tenant?.name ?? '—'}</div>
          </div>
        </div>
      </section>

      <ChangePasswordCard />
    </div>
  );
};
