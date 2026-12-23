import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useTenant } from '../contexts/TenantContext';
import { supabase } from '../lib/supabase';
import { formatAuditAction, formatIstDateTime } from '../lib/formatters';
import type { AuditLogEntry, AuditSeverity } from '../types/domain';

const PAGE_SIZE = 25;

export const AuditLogsPage: React.FC = () => {
  const { tenant } = useTenant();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [severity, setSeverity] = useState<'all' | AuditSeverity>('all');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrMsg(null);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let q = supabase
      .from('audit_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (severity !== 'all') {
      q = q.eq('severity', severity);
    }

    const { data, count, error } = await q;
    setLoading(false);
    if (error) {
      setErrMsg(error.message);
      return;
    }
    setLogs((data as AuditLogEntry[]) ?? []);
    setTotalCount(count ?? 0);
  }, [severity, page]);

  useEffect(() => {
    load();
  }, [load]);

  if (!tenant) return null;

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 cos-secondary-text" /> Security & Activity Audit Trail
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            Append-only immutable log scoped to {tenant.name} ({totalCount.toLocaleString()} events • 25/page)
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(['all', 'info', 'warning', 'critical'] as const).map((sev) => (
            <button
              key={sev}
              onClick={() => {
                setPage(1);
                setSeverity(sev);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border cursor-pointer ${
                severity === sev ? 'cos-primary-bg border-transparent' : 'cos-border cos-surface-muted'
              }`}
            >
              {sev}
            </button>
          ))}
          <button
            onClick={load}
            className="p-2 rounded-xl border cos-border cos-surface-muted cursor-pointer"
            aria-label="Refresh audit logs"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {errMsg && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs">{errMsg}</div>
      )}

      <div className="cos-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="cos-surface-muted border-b cos-border uppercase cos-text-muted">
              <tr>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Metadata</th>
                <th className="px-4 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y cos-border">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold uppercase text-[10px] ${
                        log.severity === 'critical'
                          ? 'cos-badge-danger'
                          : log.severity === 'warning'
                          ? 'cos-badge-warning'
                          : 'cos-badge-success'
                      }`}
                    >
                      {log.severity === 'critical' && <ShieldAlert className="h-3 w-3" />}
                      {log.severity}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium" title={log.action}>
                    {formatAuditAction(log.action)}
                  </td>
                  <td className="px-4 py-3">
                    <div>{log.actor_email ?? 'Anonymous'}</div>
                    <div className="cos-text-muted">{log.actor_role}</div>
                  </td>
                  <td className="px-4 py-3 font-mono-code text-[11px] cos-text-muted max-w-xs truncate">
                    {JSON.stringify(log.metadata)}
                  </td>
                  <td className="px-4 py-3 cos-tabular cos-text-muted whitespace-nowrap">
                    {formatIstDateTime(log.created_at)}
                  </td>
                </tr>
              ))}
              {logs.length === 0 && !loading && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center cos-text-muted">
                    No audit entries found for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-4 py-3 border-t cos-border flex items-center justify-between text-xs">
          <span className="cos-text-muted">
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
