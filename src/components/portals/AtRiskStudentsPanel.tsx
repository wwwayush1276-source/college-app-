import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { StudentRecord } from '../../types/domain';

const PAGE_SIZE = 25;

interface PaginatedResult {
  items: StudentRecord[];
  total_count: number;
  page: number;
  page_size: number;
}

export const AtRiskStudentsPanel: React.FC<{ subtitle?: string }> = ({ subtitle }) => {
  const [rows, setRows] = useState<StudentRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    const { data, error } = await supabase.rpc('search_students_paginated', {
      p_search: null,
      p_branch: null,
      p_semester: null,
      p_fee_status: null,
      p_sort_by: 'attendance_asc',
      p_page: page,
      p_page_size: PAGE_SIZE,
      p_cursor_name: null,
      p_cursor_id: null,
      p_max_attendance_pct: 75,
    });
    setLoading(false);

    if (error) {
      setErr(error.message);
      setRows([]);
      setTotalCount(0);
      return;
    }

    const parsed = (data ?? {}) as Partial<PaginatedResult>;
    setRows(parsed.items ?? []);
    setTotalCount(Number(parsed.total_count ?? 0));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <section className="cos-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 cos-warning-text shrink-0" />
            At-Risk Students (&lt; 75% Attendance)
          </h2>
          <p className="text-xs cos-text-muted mt-0.5">
            {subtitle ?? 'Sorted worst attendance first via RLS-enforced server pagination'}
          </p>
        </div>
        <span className="text-xs font-mono-code cos-text-muted">
          {totalCount.toLocaleString()} flagged
        </span>
      </div>

      {err && <div className="p-3 rounded-xl border cos-alert-danger text-xs">{err}</div>}

      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs cos-text-muted">
          <RefreshCw className="h-4 w-4 animate-spin cos-primary-text" />
          Loading at-risk students…
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4 rounded-xl cos-surface-muted border cos-border text-xs cos-text-muted">
          No students are currently below 75% attendance.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b cos-border cos-text-muted">
                <th className="py-2 pr-3 font-semibold">Student</th>
                <th className="py-2 px-3 font-semibold">Branch</th>
                <th className="py-2 px-3 font-semibold">Semester</th>
                <th className="py-2 pl-3 font-semibold text-right">Current %</th>
              </tr>
            </thead>
            <tbody className="divide-y cos-border">
              {rows.map((stu) => (
                <tr key={stu.id} className="hover:cos-surface-muted">
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold">{stu.full_name}</div>
                    <div className="text-[11px] font-mono-code cos-text-muted">{stu.roll_number}</div>
                  </td>
                  <td className="py-2.5 px-3">{stu.branch}</td>
                  <td className="py-2.5 px-3 font-mono-code">Sem {stu.semester}</td>
                  <td className="py-2.5 pl-3 text-right">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono-code font-semibold cos-badge-danger">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      {Number(stu.attendance_pct).toFixed(1)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalCount > PAGE_SIZE && (
        <div className="pt-2 border-t cos-border flex items-center justify-between text-xs">
          <span className="cos-text-muted">
            Page <strong>{page}</strong> of <strong>{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
