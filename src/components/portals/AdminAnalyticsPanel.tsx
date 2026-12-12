import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, BarChart3, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { AuditLogEntry, TenantBranding } from '../../types/domain';
import { AtRiskStudentsPanel } from './AtRiskStudentsPanel';

interface AnalyticsState {
  totalStudents: number;
  below75Count: number;
  feePaid: number;
  feePartial: number;
  feePending: number;
  feeOverdue: number;
}

export const AdminAnalyticsPanel: React.FC<{
  tenant: TenantBranding;
  basePrefix: string;
}> = ({ tenant, basePrefix }) => {
  const [stats, setStats] = useState<AnalyticsState>({
    totalStudents: 0,
    below75Count: 0,
    feePaid: 0,
    feePartial: 0,
    feePending: 0,
    feeOverdue: 0,
  });
  const [recentAudits, setRecentAudits] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const [
        totalRes,
        below75Res,
        paidRes,
        partialRes,
        pendingRes,
        overdueRes,
        auditsRes,
      ] = await Promise.all([
        supabase.from('students').select('id', { count: 'exact', head: true }),
        supabase.from('students').select('id', { count: 'exact', head: true }).lt('attendance_pct', 75),
        supabase.from('students').select('id', { count: 'exact', head: true }).eq('fee_status', 'paid'),
        supabase.from('students').select('id', { count: 'exact', head: true }).eq('fee_status', 'partial'),
        supabase.from('students').select('id', { count: 'exact', head: true }).eq('fee_status', 'pending'),
        supabase.from('students').select('id', { count: 'exact', head: true }).eq('fee_status', 'overdue'),
        supabase
          .from('audit_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .range(0, 4),
      ]);

      if (!active) return;
      setStats({
        totalStudents: totalRes.count ?? 0,
        below75Count: below75Res.count ?? 0,
        feePaid: paidRes.count ?? 0,
        feePartial: partialRes.count ?? 0,
        feePending: pendingRes.count ?? 0,
        feeOverdue: overdueRes.count ?? 0,
      });
      setRecentAudits((auditsRes.data as AuditLogEntry[]) ?? []);
    };

    load();
    return () => {
      active = false;
    };
  }, [tenant.id]);

  const compliantCount = Math.max(0, stats.totalStudents - stats.below75Count);
  const rootStyle =
    typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const warningColor = rootStyle?.getPropertyValue('--cos-warning').trim() || tenant.palette.accent;
  const dangerColor = rootStyle?.getPropertyValue('--cos-danger').trim() || tenant.palette.primary;

  const feeChartData = [
    { name: 'Paid', count: stats.feePaid, color: tenant.palette.secondary },
    { name: 'Partial', count: stats.feePartial, color: warningColor },
    { name: 'Pending', count: stats.feePending, color: tenant.palette.accent },
    { name: 'Overdue', count: stats.feeOverdue, color: dangerColor },
  ];

  const attendanceChartData = [
    { name: '≥ 75% Target', value: compliantCount, color: tenant.palette.primary },
    { name: 'Below 75%', value: stats.below75Count, color: dangerColor },
  ];

  return (
    <div className="space-y-6" data-testid="admin-analytics-panel">
      {/* Head:true Count KPI Row */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="cos-card p-5">
          <div className="flex items-center justify-between text-xs cos-text-muted">
            <span>Total Students (Head Count)</span>
            <Users className="h-4 w-4 cos-primary-text" />
          </div>
          <div className="font-display text-3xl font-bold mt-2">
            {stats.totalStudents.toLocaleString()}
          </div>
          <div className="text-[11px] cos-text-muted mt-1">
            Zero-row transfer via <code className="font-mono-code">count: exact, head: true</code>
          </div>
        </div>

        <div className="cos-card p-5">
          <div className="flex items-center justify-between text-xs cos-text-muted">
            <span>Below 75% Attendance</span>
            <AlertTriangle className="h-4 w-4 cos-warning-text" />
          </div>
          <div className="font-display text-3xl font-bold mt-2 cos-warning-text">
            {stats.below75Count.toLocaleString()}
          </div>
          <Link to={`${basePrefix}/admin/students`} className="text-[11px] cos-primary-text font-semibold mt-1 inline-block">
            Filter in Student Directory →
          </Link>
        </div>

        <div className="cos-card p-5">
          <div className="flex items-center justify-between text-xs cos-text-muted">
            <span>Fee Dues (Pending / Overdue)</span>
            <BarChart3 className="h-4 w-4 cos-accent-text" />
          </div>
          <div className="font-display text-3xl font-bold mt-2">
            {(stats.feePending + stats.feeOverdue).toLocaleString()}
          </div>
          <div className="text-[11px] cos-text-muted mt-1">
            {stats.feePaid.toLocaleString()} paid • {stats.feePartial.toLocaleString()} partial
          </div>
        </div>
      </div>

      {/* Recharts Visualizations + Audit Preview */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 cos-card p-5 space-y-3">
          <h2 className="font-display font-bold text-base">Fee Status Distribution</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={feeChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={tenant.palette.border} />
                <XAxis dataKey="name" tick={{ fill: tenant.palette.textMuted, fontSize: 11 }} />
                <YAxis tick={{ fill: tenant.palette.textMuted, fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tenant.palette.surface,
                    borderColor: tenant.palette.border,
                    color: tenant.palette.text,
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {feeChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-3 cos-card p-5 space-y-3">
          <h2 className="font-display font-bold text-base">Attendance Compliance</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={attendanceChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={72}
                  paddingAngle={3}
                >
                  {attendanceChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: tenant.palette.surface,
                    borderColor: tenant.palette.border,
                    color: tenant.palette.text,
                    borderRadius: '0.75rem',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 cos-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 cos-secondary-text" /> Recent Audit Trail
            </h2>
            <Link to={`${basePrefix}/audit-logs`} className="text-xs font-semibold cos-primary-text">
              View All →
            </Link>
          </div>
          <div className="space-y-2">
            {recentAudits.length === 0 ? (
              <p className="text-xs cos-text-muted">No recent audit logs.</p>
            ) : (
              recentAudits.map((log) => (
                <div key={log.id} className="p-2.5 rounded-xl cos-surface-muted border cos-border text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code font-semibold truncate">{log.action}</span>
                    {log.severity === 'critical' && <ShieldAlert className="h-3.5 w-3.5 cos-danger-text shrink-0" />}
                  </div>
                  <div className="text-[11px] cos-text-muted truncate">
                    {log.actor_email ?? 'system'} • {new Date(log.created_at).toLocaleTimeString()}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <AtRiskStudentsPanel subtitle="College-wide students below 75% attendance, sorted worst first" />
    </div>
  );
};
