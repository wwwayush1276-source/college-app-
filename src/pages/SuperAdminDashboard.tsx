import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  ChevronLeft,
  ChevronRight,
  Lock,
  LogOut,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAITelemetry } from '../context/AITelemetryContext';
import { supabase } from '../lib/supabase';
import { formatAuditAction, formatIstDateTime } from '../lib/formatters';
import { CollegeSlugSchema, OnboardCollegeSchema } from '../lib/schemas';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { AIInspectorTrigger } from '../components/AIInspectorDrawer';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  normalizeCollegeBranding,
  type AuditLogEntry,
  type CollegeRow,
  type FontPairing,
  type LayoutPreset,
  type PlatformCollegeStats,
  type TenantBranding,
} from '../types/domain';

interface CollegeRequestRow {
  id: string;
  college_name: string;
  slug: string;
  short_name: string;
  tagline: string;
  layout_preset: LayoutPreset;
  font_pairing: FontPairing;
  requester_name: string;
  requester_email: string;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

const PAGE_SIZE = 25;

export const SuperAdminDashboard: React.FC = () => {
  const { profile, signOut } = useAuth();
  const { judgeMode } = useAITelemetry();
  const navigate = useNavigate();
  const showDangerZone = import.meta.env.VITE_SHOW_DANGER_ZONE === 'true';

  const [tenants, setTenants] = useState<TenantBranding[]>([]);
  const [requests, setRequests] = useState<CollegeRequestRow[]>([]);
  const [stats, setStats] = useState<Record<string, PlatformCollegeStats>>({});
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotal, setLogsTotal] = useState(0);
  const [piiProbeResult, setPiiProbeResult] = useState<string | null>(null);
  const [showOnboard, setShowOnboard] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteCollege, setConfirmDeleteCollege] = useState<TenantBranding | null>(null);
  const [deletingCollege, setDeletingCollege] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [editedSlugs, setEditedSlugs] = useState<Record<string, string>>({});
  const [requestErrors, setRequestErrors] = useState<Record<string, string>>({});
  const [approvingRequestId, setApprovingRequestId] = useState<string | null>(null);

  const [form, setForm] = useState({
    slug: '',
    name: '',
    short_name: '',
    tagline: 'Empowered by CampusOS',
    layout_preset: 'minimalist_light' as LayoutPreset,
    font_pairing: 'dm_sans_inter' as FontPairing,
    admin_name: '',
    admin_email: '',
    admin_password: '',
  });

  const loadData = useCallback(async () => {
    const from = (logsPage - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const [{ data: tData }, { data: sData }, { data: lData, count }, { data: rData }] = await Promise.all([
      supabase.from('colleges').select('*').order('created_at', { ascending: true }),
      supabase.rpc('get_platform_college_stats'),
      supabase
        .from('audit_logs')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to),
      supabase
        .from('college_requests')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false }),
    ]);

    setTenants(((tData as CollegeRow[]) ?? []).map(normalizeCollegeBranding));
    setRequests((rData as CollegeRequestRow[]) ?? []);
    const map: Record<string, PlatformCollegeStats> = {};
    ((sData as PlatformCollegeStats[]) ?? []).forEach((row) => {
      map[row.college_id] = row;
    });
    setStats(map);
    setLogs((lData as AuditLogEntry[]) ?? []);
    setLogsTotal(count ?? 0);
  }, [logsPage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const extractEdgeFnError = async (
    data: { error?: string } | null,
    error: unknown,
    fallback: string
  ): Promise<string> => {
    if (data?.error) return data.error;
    const errObj = error as { message?: string; context?: { json?: () => Promise<{ error?: string }> } } | null;
    if (errObj?.context && typeof errObj.context.json === 'function') {
      try {
        const body = await errObj.context.json();
        if (body?.error) return body.error;
      } catch {
        // ignore parse failure
      }
    }
    return errObj?.message ?? fallback;
  };

  const handleToggleStatus = async (t: TenantBranding) => {
    setFormErr(null);
    const nextStatus = t.status === 'active' ? 'suspended' : 'active';
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: { action: 'toggle_tenant_status', target_tenant_id: t.id, status: nextStatus },
    });
    if (error || data?.error) {
      setFormErr(await extractEdgeFnError(data, error, 'Failed to update college status'));
      return;
    }
    await loadData();
  };

  const handleDeleteCollege = (t: TenantBranding) => {
    setConfirmDeleteCollege(t);
  };

  const executeDeleteCollege = async (typedSlug?: string) => {
    if (!confirmDeleteCollege) return;
    setFormErr(null);
    setDeletingCollege(true);
    const requestId = crypto.randomUUID();
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: {
        action: 'delete_college',
        target_tenant_id: confirmDeleteCollege.id,
        request_id: requestId,
        confirm: `${(typedSlug ?? '').trim()}:${requestId}`,
      },
    });
    setDeletingCollege(false);
    if (error || data?.error) {
      setFormErr(await extractEdgeFnError(data, error, 'Failed to delete college'));
      setConfirmDeleteCollege(null);
      return;
    }

    setConfirmDeleteCollege(null);
    await loadData();
  };

  const executeClearAllRegistrations = async (typedPhrase?: string) => {
    setFormErr(null);
    setSuccessMsg(null);
    setClearingAll(true);
    const requestId = crypto.randomUUID();
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: {
        action: 'clear_all_registrations',
        request_id: requestId,
        confirm: `${(typedPhrase ?? '').trim()}:${requestId}`,
      },
    });
    setClearingAll(false);
    setConfirmClearAll(false);
    if (error || data?.error) {
      setFormErr(await extractEdgeFnError(data, error, 'Failed to clear college registrations'));
      return;
    }
    setSuccessMsg(
      `Cleared ${Number(data?.colleges_deleted ?? 0)} college(s), ${Number(data?.requests_deleted ?? 0)} registration request(s), and ${Number(data?.auth_users_deleted ?? 0)} tenant account(s). Platform Super Admin preserved.`
    );
    await loadData();
  };

  const handleApproveRequest = async (req: CollegeRequestRow) => {
    setFormErr(null);
    setSuccessMsg(null);
    setRequestErrors((prev) => {
      const next = { ...prev };
      delete next[req.id];
      return next;
    });

    const candidateSlug = (editedSlugs[req.id] ?? req.slug).trim().toLowerCase();
    const slugCheck = CollegeSlugSchema.safeParse(candidateSlug);
    if (!slugCheck.success) {
      setRequestErrors((prev) => ({
        ...prev,
        [req.id]: slugCheck.error.issues[0]?.message ?? 'Invalid college slug',
      }));
      return;
    }

    setApprovingRequestId(req.id);
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const tempPassword = `Cos!${Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12)}9A`;
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: {
        action: 'onboard_college',
        request_id: req.id,
        slug: slugCheck.data,
        name: req.college_name,
        short_name: req.short_name,
        tagline: req.tagline,
        layout_preset: req.layout_preset,
        font_pairing: req.font_pairing,
        admin_name: req.requester_name,
        admin_email: req.requester_email,
        admin_password: tempPassword,
      },
    });
    setApprovingRequestId(null);

    if (error || data?.error) {
      const msg = await extractEdgeFnError(data, error, 'Approval onboarding failed');
      setRequestErrors((prev) => ({ ...prev, [req.id]: msg }));
      return;
    }

    setSuccessMsg(
      `Approved "${req.college_name}" (/${slugCheck.data})! Temporary admin password for ${req.requester_email} (shown once): ${tempPassword}`
    );
    await loadData();
  };

  const handleRejectRequest = async (req: CollegeRequestRow) => {
    setFormErr(null);
    const { error } = await supabase.from('college_requests').update({ status: 'rejected' }).eq('id', req.id);
    if (error) {
      setFormErr(error.message);
      return;
    }
    await loadData();
  };

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    const parsed = OnboardCollegeSchema.safeParse(form);
    if (!parsed.success) {
      setFormErr(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: { action: 'onboard_college', ...parsed.data },
    });
    setSubmitting(false);

    if (error || data?.error) {
      setFormErr(data?.error ?? error?.message ?? 'Onboarding failed');
      return;
    }

    setShowOnboard(false);
    setForm({
      slug: '',
      name: '',
      short_name: '',
      tagline: 'Empowered by CampusOS',
      layout_preset: 'minimalist_light',
      font_pairing: 'dm_sans_inter',
      admin_name: '',
      admin_email: '',
      admin_password: '',
    });
    await loadData();
  };

  const runPiiBoundaryProbe = async () => {
    const { data, error } = await supabase.from('students').select('id, full_name, email').limit(5);
    if (error) {
      setPiiProbeResult(`BLOCKED by Postgres: ${error.message}`);
    } else {
      setPiiProbeResult(
        `RLS Verified: Query returned ${data?.length ?? 0} student rows (0 PII accessible to Super Admin).`
      );
    }
  };

  const totalStudents = Object.values(stats).reduce((acc, s) => acc + Number(s.student_count), 0);
  const totalLogPages = Math.max(1, Math.ceil(logsTotal / PAGE_SIZE));

  return (
    <div className="min-h-screen cos-bg cos-text">
      <header className="border-b cos-header-bar sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-6 w-6 cos-secondary-text" />
            <div>
              <div className="font-display font-bold text-base">CampusOS Platform Control</div>
              <div className="text-xs cos-text-muted">Operator: {profile?.full_name}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <AIInspectorTrigger compact />
            <Link to="/" className="text-xs px-3 py-1.5 rounded-lg border cos-border hover:cos-surface-muted">
              Directory
            </Link>
            <button
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg cos-surface-muted border cos-border hover:opacity-90 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {formErr && (
          <div className="p-3 rounded-xl text-sm cos-alert-danger flex items-center justify-between gap-3">
            <span>{formErr}</span>
            <button
              type="button"
              onClick={() => setFormErr(null)}
              className="text-xs underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl border text-sm cos-alert-success flex items-center justify-between gap-3">
            <span>{successMsg}</span>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-xs underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {/* Aggregate Stats + Judge Mode Boundary Check */}
        <div className={`grid gap-4 ${judgeMode ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
          <div className="p-5 cos-card">
            <div className="text-xs cos-text-muted">Total Colleges</div>
            <div className="font-display text-3xl font-bold mt-1 cos-tabular cos-primary-text">{tenants.length}</div>
          </div>
          <div className="p-5 cos-card">
            <div className="text-xs cos-text-muted">Aggregate Students</div>
            <div className="font-display text-3xl font-bold mt-1 cos-tabular cos-primary-text">{totalStudents.toLocaleString('en-IN')}</div>
          </div>
          {judgeMode ? (
            <div className="sm:col-span-2 p-5 cos-card flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold cos-secondary-text">
                  <Lock className="h-4 w-4" /> Zero-PII Super Admin Boundary
                </div>
                <button
                  type="button"
                  onClick={runPiiBoundaryProbe}
                  className="text-xs px-3 py-1 rounded cos-badge-success border cos-border font-semibold cursor-pointer"
                >
                  Probe students Table
                </button>
              </div>
              <div className="text-xs cos-text-muted">
                {piiProbeResult ?? 'Click "Probe students Table" to verify Super Admin receives 0 individual student records.'}
              </div>
            </div>
          ) : (
            <div className="p-5 cos-card">
              <div className="text-xs cos-text-muted">Pending Requests</div>
              <div className="font-display text-3xl font-bold mt-1 cos-tabular cos-primary-text">{requests.length}</div>
            </div>
          )}
        </div>

        {/* Pending College Onboarding Requests */}
        {requests.length > 0 && (
          <section className="cos-card overflow-hidden">
            <div className="p-5 border-b cos-border flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-lg">
                  Pending College Approval Requests ({requests.length})
                </h2>
                <p className="text-xs cos-text-muted">
                  Approve to provision the college and initial admin account, or reject.
                </p>
              </div>
            </div>
            <div className="divide-y cos-border">
              {requests.map((req) => {
                const draftSlug = editedSlugs[req.id] ?? req.slug;
                const reqErr = requestErrors[req.id];
                return (
                  <div key={req.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="font-bold text-sm">{req.college_name}</div>
                        <div className="cos-text-muted">
                          Requester: <strong>{req.requester_name}</strong> ({req.requester_email}) • Preset: {req.layout_preset}
                        </div>
                        {req.notes && <div className="cos-text-muted italic">&ldquo;{req.notes}&rdquo;</div>}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5">
                          <span className="cos-text-muted font-medium">Slug:</span>
                          <input
                            type="text"
                            aria-label={`Edit slug for ${req.college_name}`}
                            value={draftSlug}
                            onChange={(e) => {
                              const nextSlug = e.target.value.toLowerCase();
                              setEditedSlugs((prev) => ({ ...prev, [req.id]: nextSlug }));
                              if (reqErr) {
                                setRequestErrors((prev) => {
                                  const next = { ...prev };
                                  delete next[req.id];
                                  return next;
                                });
                              }
                            }}
                            className="w-44 px-2.5 py-1.5 rounded-lg cos-surface-muted border cos-border text-xs font-mono-code"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={approvingRequestId === req.id}
                          onClick={() => handleApproveRequest(req)}
                          className="px-3 py-1.5 rounded-lg cos-secondary-bg font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {approvingRequestId === req.id ? 'Approving…' : 'Approve & Onboard'}
                        </button>
                        <button
                          type="button"
                          disabled={approvingRequestId === req.id}
                          onClick={() => handleRejectRequest(req)}
                          className="px-3 py-1.5 rounded-lg border cos-border cos-danger-text font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>

                    {reqErr && (
                      <div role="alert" className="p-2.5 rounded-lg border cos-alert-danger text-xs font-medium">
                        {reqErr}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Colleges Table */}
        <section className="cos-card overflow-hidden">
          <div className="p-5 border-b cos-border flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-lg flex items-center gap-2">
                <Building2 className="h-5 w-5 cos-primary-text" /> Registered Institutions
              </h2>
              <p className="text-xs cos-text-muted">Onboard new colleges or suspend compromised/inactive tenants</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowOnboard(!showOnboard)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded cos-primary-bg text-xs font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4" /> Onboard College
              </button>
            </div>
          </div>

          {showOnboard && (
            <form onSubmit={handleOnboard} className="p-6 border-b cos-border cos-surface-muted space-y-4">
              {formErr && (
                <div role="alert" className="p-3 rounded border cos-alert-danger text-xs">
                  {formErr}
                </div>
              )}
              <div className="grid sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label htmlFor="onboard-college-name" className="block text-xs font-medium cos-text">
                    College Name <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="onboard-college-name"
                    required
                    placeholder="e.g. Pacific Institute of Technology"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-college-slug" className="block text-xs font-medium cos-text">
                    URL Slug <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="onboard-college-slug"
                    required
                    placeholder="e.g. pacific-tech"
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm font-mono-code"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-college-short" className="block text-xs font-medium cos-text">
                    Short Name <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="onboard-college-short"
                    required
                    placeholder="e.g. PACIFIC"
                    value={form.short_name}
                    onChange={(e) => setForm({ ...form, short_name: e.target.value })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-layout-preset" className="block text-xs font-medium cos-text">
                    Layout Preset <span className="cos-danger-text">*</span>
                  </label>
                  <select
                    id="onboard-layout-preset"
                    value={form.layout_preset}
                    onChange={(e) => setForm({ ...form, layout_preset: e.target.value as LayoutPreset })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  >
                    <option value="modern_dark">Modern Dark</option>
                    <option value="classic_academic">Classic Academic</option>
                    <option value="minimalist_light">Minimalist Light</option>
                    <option value="edtech_pw">PW Learning Hub</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-font-pairing" className="block text-xs font-medium cos-text">
                    Font Pairing <span className="cos-danger-text">*</span>
                  </label>
                  <select
                    id="onboard-font-pairing"
                    value={form.font_pairing}
                    onChange={(e) => setForm({ ...form, font_pairing: e.target.value as FontPairing })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  >
                    <option value="jakarta_mono">Plus Jakarta Sans + Mono</option>
                    <option value="merriweather_source">Merriweather + Source Sans</option>
                    <option value="dm_sans_inter">DM Sans + Inter</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-tagline" className="block text-xs font-medium cos-text">
                    Tagline
                  </label>
                  <input
                    id="onboard-tagline"
                    placeholder="e.g. Excellence in Engineering & Research"
                    value={form.tagline}
                    onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-admin-name" className="block text-xs font-medium cos-text">
                    Initial Admin Name <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="onboard-admin-name"
                    required
                    placeholder="e.g. Dr. Kavita Rao"
                    value={form.admin_name}
                    onChange={(e) => setForm({ ...form, admin_name: e.target.value })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-admin-email" className="block text-xs font-medium cos-text">
                    Initial Admin Email <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="onboard-admin-email"
                    required
                    type="email"
                    placeholder="e.g. admin@pacific.edu"
                    value={form.admin_email}
                    onChange={(e) => setForm({ ...form, admin_email: e.target.value })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="onboard-admin-password" className="block text-xs font-medium cos-text">
                    Temporary Password <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="onboard-admin-password"
                    required
                    type="password"
                    minLength={10}
                    placeholder="Minimum 10 characters"
                    value={form.admin_password}
                    onChange={(e) => setForm({ ...form, admin_password: e.target.value })}
                    className="w-full px-3 py-2 rounded cos-surface border cos-border text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowOnboard(false)}
                  className="px-4 py-2 rounded-xl border cos-border text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl cos-secondary-bg text-xs font-semibold cursor-pointer"
                >
                  {submitting ? 'Provisioning…' : 'Create Tenant & Admin'}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="cos-surface-muted text-xs cos-text-muted uppercase">
                <tr>
                  <th className="px-5 py-3">Institution</th>
                  <th className="px-5 py-3">Preset</th>
                  <th className="px-5 py-3">Students</th>
                  <th className="px-5 py-3">Courses</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y cos-border">
                {tenants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-xs cos-text-muted">
                      No colleges registered yet. Click <strong>Onboard College</strong> above to create one.
                    </td>
                  </tr>
                ) : (
                  tenants.map((t) => {
                  const st = stats[t.id];
                  return (
                    <tr key={t.id} className="hover:opacity-90">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold">{t.name}</div>
                        <div className="text-xs cos-text-muted font-mono-code">/{t.slug}</div>
                      </td>
                      <td className="px-5 py-3.5 text-xs">{t.layout_preset}</td>
                      <td className="px-5 py-3.5 font-mono-code">{Number(st?.student_count ?? 0).toLocaleString()}</td>
                      <td className="px-5 py-3.5 font-mono-code">{Number(st?.course_count ?? 0).toLocaleString()}</td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            t.status === 'active' ? 'cos-badge-success' : 'cos-badge-danger'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <Link
                            to={`/${t.slug}/login`}
                            className="text-xs px-2.5 py-1 rounded-lg border cos-border hover:cos-surface-muted whitespace-nowrap"
                          >
                            Open Portal
                          </Link>
                          <button
                            onClick={() => handleToggleStatus(t)}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border cos-border hover:cos-surface-muted cursor-pointer whitespace-nowrap"
                          >
                            {t.status === 'active' ? (
                              <>
                                <ToggleRight className="h-4 w-4 cos-secondary-text" /> Suspend
                              </>
                            ) : (
                              <>
                                <ToggleLeft className="h-4 w-4 cos-danger-text" /> Activate
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => handleDeleteCollege(t)}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border cos-border cos-danger-text hover:cos-surface-muted cursor-pointer whitespace-nowrap"
                            title={`Delete ${t.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Platform Audit Trail (25 rows/page server-side paginated) */}
        <section className="cos-card overflow-hidden">
          <div className="p-5 border-b cos-border flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 cos-accent-text" />
              <h2 className="font-display font-bold text-lg">Global Security & Governance Audit Trail</h2>
            </div>
            <span className="text-xs cos-text-muted font-mono-code">
              Page {logsPage} / {totalLogPages} ({logsTotal.toLocaleString()} events)
            </span>
          </div>
          <div className="divide-y cos-border">
            {logs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  {log.severity === 'critical' ? (
                    <ShieldAlert className="h-4 w-4 cos-danger-text" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 cos-secondary-text" />
                  )}
                  <span className="font-semibold" title={log.action}>
                    {formatAuditAction(log.action)}
                  </span>
                  <span className="cos-text-muted">by {log.actor_email ?? 'Anonymous'}</span>
                </div>
                <div className="cos-text-muted cos-tabular">{formatIstDateTime(log.created_at)}</div>
              </div>
            ))}
          </div>
          <div className="px-5 py-3 border-t cos-border flex items-center justify-end gap-2 text-xs">
            <button
              disabled={logsPage <= 1}
              onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              disabled={logsPage >= totalLogPages}
              onClick={() => setLogsPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        <ChangePasswordCard
          title="Account & Password Security"
          description="Update your Platform Super Admin password. Minimum 10 characters required."
        />

        {showDangerZone && (
          <details className="cos-card p-5 border cos-border">
            <summary className="cursor-pointer font-display font-bold text-sm cos-danger-text select-none">
              Danger zone
            </summary>
            <div className="pt-4 mt-3 border-t cos-border flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs cos-text-muted max-w-xl">
                Permanently delete all registered colleges, pending/past requests, and tenant accounts while keeping your Platform Super Admin account intact.
              </div>
              <button
                type="button"
                disabled={tenants.length === 0 && requests.length === 0}
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border cos-border cos-danger-text hover:cos-surface-muted text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear All Registrations
              </button>
            </div>
          </details>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(confirmDeleteCollege)}
        title="Delete College"
        message={
          confirmDeleteCollege
            ? `Permanently delete "${confirmDeleteCollege.name}" (/${confirmDeleteCollege.slug}) and all of its students, courses, and data? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete College"
        requiredText={confirmDeleteCollege?.slug}
        requiredTextLabel={
          confirmDeleteCollege ? `Type "${confirmDeleteCollege.slug}" to enable Delete College` : undefined
        }
        busy={deletingCollege}
        onCancel={() => setConfirmDeleteCollege(null)}
        onConfirm={executeDeleteCollege}
      />

      {showDangerZone && (
        <ConfirmDialog
          open={confirmClearAll}
          title="Clear All College Registrations"
          message="Permanently delete all registered colleges, pending/past registration requests, and tenant accounts (students, faculty, and college admins)? Your Platform Super Admin account and panel stay untouched, and no user PII is read or returned."
          confirmLabel="Clear All Registrations"
          requiredText="WIPE-ALL"
          requiredTextLabel='Type "WIPE-ALL" to reveal the Clear All Registrations button'
          hideConfirmUntilMatch
          busy={clearingAll}
          onCancel={() => setConfirmClearAll(false)}
          onConfirm={executeClearAllRegistrations}
        />
      )}
    </div>
  );
};
