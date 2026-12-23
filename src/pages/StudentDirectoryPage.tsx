import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import {
  useAITelemetry,
  withAITelemetry,
  type TrackCallTelemetryOverride,
} from '../context/AITelemetryContext';
import { parseCsvText, SAMPLE_STUDENT_CSV } from '../lib/csv';
import { CreateStudentSchema, EditStudentSchema, StudentCsvRowSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ModalDialog } from '../components/ModalDialog';
import type { FeeStatus, StudentRecord, StudentStatus } from '../types/domain';

interface SearchResponse {
  items: StudentRecord[];
  total_count: number;
  page: number;
  page_size: number;
}

export const StudentDirectoryPage: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { role, logAuditEvent } = useAuth();
  const { trackAICall, judgeMode } = useAITelemetry();

  const [rows, setRows] = useState<StudentRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [queryMs, setQueryMs] = useState<number | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<StudentRecord | null>(null);
  const [deletingStudent, setDeletingStudent] = useState(false);
  const [branch, setBranch] = useState('');
  const [semester, setSemester] = useState('');
  const [feeStatus, setFeeStatus] = useState<'' | FeeStatus>('');
  const [maxAttendancePct, setMaxAttendancePct] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState('name_asc');
  const [useCursorNext, setUseCursorNext] = useState(false);

  // Ask Campus (Admin natural-language query)
  const [askQuery, setAskQuery] = useState('');
  const [askingCampus, setAskingCampus] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [interpretedSummary, setInterpretedSummary] = useState<string | null>(null);
  const skipNextFetchRef = useRef(false);

  const [branches, setBranches] = useState<string[]>([]);
  const [semesters, setSemesters] = useState<number[]>([]);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [newStu, setNewStu] = useState({
    full_name: '',
    email: '',
    password: '',
    roll_number: '',
    branch: 'Computer Science',
    enrollment_year: 2026,
    semester: 1,
    create_login: false,
  });

  const [editStu, setEditStu] = useState({
    full_name: '',
    branch: '',
    semester: 1,
    cgpa: 3.5,
    attendance_pct: 90,
    fee_status: 'paid' as FeeStatus,
    status: 'active' as StudentStatus,
  });

  const [csvRows, setCsvRows] = useState<Array<Record<string, string>>>([]);
  const [csvValidationErrs, setCsvValidationErrs] = useState<string[]>([]);
  const [csvReport, setCsvReport] = useState<{
    submitted: number;
    inserted: number;
    duplicates_skipped: number;
    invalid: number;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);

  // 300ms debounced search
  useEffect(() => {
    if (searchInput === debouncedSearch) return;
    const t = setTimeout(() => {
      setPage(1);
      setUseCursorNext(false);
      setDebouncedSearch(searchInput);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    supabase.rpc('get_college_student_facets').then(({ data }) => {
      if (data) {
        const d = data as { branches?: string[]; semesters?: number[] };
        setBranches(d.branches ?? []);
        setSemesters(d.semesters ?? []);
      }
    });
  }, [tenant?.id]);

  const fetchStudents = useCallback(
    async (cursorOverride?: { name: string; id: string }) => {
      setLoading(true);
      const t0 = performance.now();

      const { data, error } = await supabase.rpc('search_students_paginated', {
        p_search: debouncedSearch || null,
        p_branch: branch || null,
        p_semester: semester ? Number(semester) : null,
        p_fee_status: feeStatus || null,
        p_sort_by: sortBy,
        p_page: page,
        p_page_size: pageSize,
        p_cursor_name: cursorOverride ? cursorOverride.name : null,
        p_cursor_id: cursorOverride ? cursorOverride.id : null,
        p_max_attendance_pct: maxAttendancePct,
      });

      const elapsed = Math.round(performance.now() - t0);
      setQueryMs(elapsed);
      setLoading(false);

      if (error) {
        setFetchError(error.message);
        setRows([]);
        setTotalCount(0);
      } else if (data) {
        setFetchError(null);
        const parsed = data as SearchResponse;
        setRows(parsed.items ?? []);
        setTotalCount(Number(parsed.total_count ?? 0));
      }
    },
    [debouncedSearch, branch, semester, feeStatus, maxAttendancePct, sortBy, page, pageSize]
  );

  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    if (!useCursorNext) {
      fetchStudents();
    }
  }, [fetchStudents, useCursorNext]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  const handleCursorNext = () => {
    if (maxAttendancePct === null && sortBy === 'name_asc' && rows.length === pageSize) {
      const last = rows[rows.length - 1];
      setUseCursorNext(true);
      setPage((p) => p + 1);
      fetchStudents({ name: last.full_name, id: last.id });
    } else if (page < totalPages) {
      setUseCursorNext(false);
      setPage((p) => p + 1);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setActionError(null);
    const parsed = CreateStudentSchema.safeParse(newStu);
    if (!parsed.success) {
      setActionError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSubmitting(true);
    if (!parsed.data.create_login) {
      const { data: inserted, error } = await supabase
        .from('students')
        .insert({
          college_id: tenant.id,
          roll_number: parsed.data.roll_number,
          full_name: parsed.data.full_name,
          email: parsed.data.email.toLowerCase(),
          branch: parsed.data.branch,
          enrollment_year: parsed.data.enrollment_year,
          semester: parsed.data.semester,
        })
        .select()
        .single();
      setSubmitting(false);

      if (error) {
        setActionError(error.message);
        return;
      }

      await logAuditEvent({
        action: 'STUDENT_CREATED',
        targetType: 'student',
        targetId: inserted.id,
        metadata: { roll_number: parsed.data.roll_number, branch: parsed.data.branch },
        tenantId: tenant.id,
      });
    } else {
      const { data, error } = await supabase.functions.invoke('manage-users', {
        body: {
          action: 'create_student',
          ...parsed.data,
          password: parsed.data.password || undefined,
        },
      });
      setSubmitting(false);

      if (error || data?.error) {
        setActionError(data?.error ?? error?.message ?? 'Failed to add student');
        return;
      }
    }

    setShowAddModal(false);
    setNewStu({
      full_name: '',
      email: '',
      password: '',
      roll_number: '',
      branch: 'Computer Science',
      enrollment_year: 2026,
      semester: 1,
      create_login: false,
    });
    fetchStudents();
  };

  const openEditModal = (stu: StudentRecord) => {
    setActionError(null);
    setEditingStudent(stu);
    setEditStu({
      full_name: stu.full_name,
      branch: stu.branch,
      semester: stu.semester,
      cgpa: Number(stu.cgpa),
      attendance_pct: Number(stu.attendance_pct),
      fee_status: stu.fee_status,
      status: stu.status,
    });
  };

  const handleUpdateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !editingStudent) return;
    setActionError(null);

    const parsed = EditStudentSchema.safeParse(editStu);
    if (!parsed.success) {
      setActionError(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    setSubmitting(true);
    const { error } = await supabase
      .from('students')
      .update(parsed.data)
      .eq('id', editingStudent.id)
      .eq('college_id', tenant.id);
    setSubmitting(false);

    if (error) {
      setActionError(error.message);
      return;
    }

    await logAuditEvent({
      action: 'STUDENT_UPDATED',
      targetType: 'student',
      targetId: editingStudent.id,
      metadata: { roll_number: editingStudent.roll_number, fee_status: parsed.data.fee_status },
      tenantId: tenant.id,
    });

    setEditingStudent(null);
    fetchStudents();
  };

  const handleDeleteStudent = (stu: StudentRecord) => {
    if (!tenant) return;
    setConfirmDeleteStudent(stu);
  };

  const executeDeleteStudent = async () => {
    if (!tenant || !confirmDeleteStudent) return;
    setDeletingStudent(true);
    const { data, error } = await supabase.functions.invoke('manage-users', {
      body: { action: 'delete_student', student_id: confirmDeleteStudent.id },
    });
    setDeletingStudent(false);

    if (error || data?.error) {
      setFetchError(data?.error ?? error?.message ?? 'Failed to delete student');
      setConfirmDeleteStudent(null);
      return;
    }

    setConfirmDeleteStudent(null);
    fetchStudents();
  };

  const handleExportCurrentPageCsv = () => {
    if (rows.length === 0) return;
    const headers = ['roll_number', 'full_name', 'email', 'branch', 'semester', 'cgpa', 'attendance_pct', 'fee_status', 'status'];
    const escape = (v: unknown) => {
      const str = String(v ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => escape(r[h as keyof StudentRecord])).join(',')),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tenant?.slug ?? 'campus'}-students-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = async (file: File | undefined) => {
    if (!file) return;
    setCsvReport(null);
    const text = await file.text();
    const parsed = parseCsvText(text);
    setCsvRows(parsed);

    const errs: string[] = [];
    parsed.slice(0, 200).forEach((row, idx) => {
      const check = StudentCsvRowSchema.safeParse(row);
      if (!check.success) {
        errs.push(`Row ${idx + 1}: ${check.error.issues[0]?.message ?? 'Invalid data'}`);
      }
    });
    setCsvValidationErrs(errs.slice(0, 10));
  };

  const handleBulkUpload = async () => {
    if (csvRows.length === 0) return;
    setSubmitting(true);
    setActionError(null);
    const { data, error } = await supabase.functions.invoke('bulk-import-students', {
      body: { rows: csvRows },
    });
    setSubmitting(false);
    if (error || data?.error) {
      setActionError(data?.error ?? error?.message ?? 'Import failed');
      return;
    }
    setCsvReport(data);
    fetchStudents();
  };

  const downloadTemplate = () => {
    const blob = new Blob([SAMPLE_STUDENT_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campusos-students-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAskCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = askQuery.trim();
    if (!q) return;

    setAskingCampus(true);
    setAskError(null);

    let data: {
      source?: 'llm' | 'fallback';
      filters?: {
        branch?: string;
        semester?: number;
        fee_status?: FeeStatus;
        max_attendance_pct?: number;
        search?: string;
      };
      results?: SearchResponse;
      telemetry?: TrackCallTelemetryOverride;
    };

    try {
      data = await trackAICall(
        {
          featureName: 'Ask Campus (Intent Router)',
          routingReason: 'Structured JSON filter intent -> search_students_paginated RPC',
          groundedContextSummary: 'Allow-listed Zod schema only (0 student rows sent to LLM)',
        },
        async ({ simulateFailover }) => {
          const { data: fnData, error } = await supabase.functions.invoke('ai-router', {
            body: {
              feature: 'ask_campus',
              payload: q,
              simulateFailover,
            },
          });

          let filters: {
            branch?: string;
            semester?: number;
            fee_status?: FeeStatus;
            max_attendance_pct?: number;
            search?: string;
          } = {};
          let source: 'llm' | 'fallback' = fnData?.source === 'fallback' ? 'fallback' : 'llm';
          let telemetry = fnData?.telemetry as TrackCallTelemetryOverride | undefined;

          if (error || fnData?.error || !fnData?.text) {
            source = 'fallback';
            telemetry = {
              tier: 'Tier 3 - Failover Backup',
              provider: 'Deterministic Template',
              modelId: 'deterministic-template',
              status: 'Failover Triggered',
              failoverReason: fnData?.error ?? error?.message ?? 'ai-router unavailable',
              fallbackChars: { inputChars: q.length, outputChars: 2 },
            };
          } else {
            const rawText = String(fnData.text).trim();
            try {
              const parsedFilters = JSON.parse(rawText) as Record<string, unknown>;
              filters = {
                branch: typeof parsedFilters.branch === 'string' ? parsedFilters.branch : undefined,
                semester:
                  typeof parsedFilters.semester === 'number' &&
                  parsedFilters.semester >= 1 &&
                  parsedFilters.semester <= 12
                    ? Math.trunc(parsedFilters.semester)
                    : undefined,
                fee_status:
                  parsedFilters.fee_status === 'paid' ||
                  parsedFilters.fee_status === 'partial' ||
                  parsedFilters.fee_status === 'pending' ||
                  parsedFilters.fee_status === 'overdue'
                    ? (parsedFilters.fee_status as FeeStatus)
                    : undefined,
                max_attendance_pct:
                  typeof parsedFilters.max_attendance_pct === 'number' &&
                  parsedFilters.max_attendance_pct >= 0 &&
                  parsedFilters.max_attendance_pct <= 100
                    ? parsedFilters.max_attendance_pct
                    : undefined,
                search: typeof parsedFilters.search === 'string' ? parsedFilters.search : undefined,
              };
            } catch {
              source = 'fallback';
              filters = {};
            }
          }

          const { data: rpcResults, error: rpcErr } = await supabase.rpc('search_students_paginated', {
            p_search: filters.search ?? null,
            p_branch: filters.branch ?? null,
            p_semester: filters.semester ?? null,
            p_fee_status: filters.fee_status ?? null,
            p_sort_by: filters.max_attendance_pct !== undefined ? 'attendance_asc' : 'name_asc',
            p_page: 1,
            p_page_size: 25,
            p_cursor_name: null,
            p_cursor_id: null,
            p_max_attendance_pct: filters.max_attendance_pct ?? null,
          });

          if (rpcErr) throw new Error(rpcErr.message);

          const combined = {
            source,
            filters,
            results: rpcResults as SearchResponse,
            telemetry,
          };
          return withAITelemetry(combined, telemetry);
        }
      );
    } catch (err) {
      setAskingCampus(false);
      setAskError(err instanceof Error ? err.message : 'Unable to load student directory.');
      return;
    }

    setAskingCampus(false);

    const filters = (data?.filters ?? {}) as {
      branch?: string;
      semester?: number;
      fee_status?: FeeStatus;
      max_attendance_pct?: number;
      search?: string;
    };

    const parts: string[] = [];
    if (filters.branch) parts.push(`Branch = ${filters.branch}`);
    if (filters.semester !== undefined) parts.push(`Semester = ${filters.semester}`);
    if (filters.max_attendance_pct !== undefined) parts.push(`Attendance < ${filters.max_attendance_pct}%`);
    if (filters.fee_status) parts.push(`Fee Status = ${filters.fee_status}`);
    if (filters.search) parts.push(`Search = "${filters.search}"`);
    setInterpretedSummary(
      data?.source === 'fallback'
        ? 'AI router fallback active — showing unfiltered directory (no filters applied)'
        : parts.length > 0
        ? parts.join(', ')
        : 'All students (no filter constraints)'
    );

    const nextSearch = filters.search ?? '';
    const nextBranch = filters.branch ?? '';
    const nextSemester = filters.semester !== undefined ? String(filters.semester) : '';
    const nextFee = filters.fee_status ?? '';
    const nextMaxAtt = filters.max_attendance_pct ?? null;
    const nextSort = filters.max_attendance_pct !== undefined ? 'attendance_asc' : sortBy;

    const depsChanged =
      page !== 1 ||
      debouncedSearch !== nextSearch ||
      branch !== nextBranch ||
      semester !== nextSemester ||
      feeStatus !== nextFee ||
      maxAttendancePct !== nextMaxAtt ||
      sortBy !== nextSort;

    if (data?.results && depsChanged) {
      skipNextFetchRef.current = true;
    }

    setPage(1);
    setUseCursorNext(false);
    setSearchInput(nextSearch);
    setDebouncedSearch(nextSearch);
    setBranch(nextBranch);
    setSemester(nextSemester);
    setFeeStatus(nextFee);
    setMaxAttendancePct(nextMaxAtt);
    if (filters.max_attendance_pct !== undefined) {
      setSortBy('attendance_asc');
    }

    if (data?.results) {
      const res = data.results as SearchResponse;
      setRows(res.items ?? []);
      setTotalCount(Number(res.total_count ?? 0));
    }
  };

  const clearAskCampus = () => {
    setAskQuery('');
    setAskError(null);
    setInterpretedSummary(null);
    setPage(1);
    setUseCursorNext(false);
    setSearchInput('');
    setDebouncedSearch('');
    setBranch('');
    setSemester('');
    setFeeStatus('');
    setMaxAttendancePct(null);
    setSortBy('name_asc');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Users className="h-6 w-6 cos-primary-text" />
            {role === 'faculty' ? 'Enrolled Course Students' : 'Student Directory'}
          </h1>
          <p className="text-xs cos-text-muted mt-1 cos-tabular">
            {totalCount.toLocaleString('en-IN')} records matched
            {judgeMode && (
              <>
                {' '}•{' '}
                {queryMs !== null && (
                  <span className="font-mono-code cos-secondary-text">Query: {queryMs}ms</span>
                )}{' '}
                • Indexed via <code className="font-mono-code">pg_trgm</code> GIN + B-tree keyset seek (25/page)
              </>
            )}
          </p>
        </div>

        {role === 'college_admin' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportCurrentPageCsv}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border cos-border cos-surface-muted text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Download className="h-4 w-4 cos-accent-text" /> Export Page (CSV)
            </button>
            <button
              type="button"
              onClick={() => {
                setCsvReport(null);
                setCsvRows([]);
                setShowCsvModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border cos-border cos-surface-muted text-xs font-semibold cursor-pointer"
            >
              <Upload className="h-4 w-4 cos-secondary-text" /> CSV Bulk Import
            </button>
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Add Student
            </button>
          </div>
        )}
      </div>

      {/* Ask Campus Natural-Language Filter (Admin only) */}
      {role === 'college_admin' && (
        <div className="cos-card p-4 space-y-3">
          <form onSubmit={handleAskCampus} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 cos-primary-text absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                maxLength={300}
                aria-label="Ask Campus natural language student search"
                value={askQuery}
                onChange={(e) => setAskQuery(e.target.value)}
                placeholder='Ask Campus: e.g. "Show Computer Science semester 5 students with attendance below 75%"'
                className="w-full pl-9 pr-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={askingCampus || askQuery.trim().length < 2}
              className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
            >
              {askingCampus ? 'Interpreting…' : 'Ask Campus'}
            </button>
          </form>

          {askError && (
            <div className="p-2.5 rounded-xl border cos-alert-warning text-xs">
              {askError}
            </div>
          )}

          {interpretedSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl cos-surface-muted border cos-border text-xs">
              <span>
                <strong>Interpreted as:</strong> {interpretedSummary} (edit any filter below)
              </span>
              <button
                type="button"
                onClick={clearAskCampus}
                className="text-xs cos-primary-text font-semibold underline cursor-pointer"
              >
                Reset
              </button>
            </div>
          )}
        </div>
      )}

      {/* Filters Bar */}
      <div className="cos-card p-4 space-y-3">
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="h-4 w-4 cos-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search students by name, roll number, or email"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search students by name, roll number, or email…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm outline-none"
            />
          </div>

          <select
            aria-label="Filter by branch"
            value={branch}
            onChange={(e) => {
              setPage(1);
              setUseCursorNext(false);
              setBranch(e.target.value);
            }}
            className="px-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
          >
            <option value="">All Branches</option>
            {branch && !branches.includes(branch) && (
              <option value={branch}>{branch}</option>
            )}
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by semester"
            value={semester}
            onChange={(e) => {
              setPage(1);
              setUseCursorNext(false);
              setSemester(e.target.value);
            }}
            className="px-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
          >
            <option value="">All Semesters</option>
            {semester && !semesters.includes(Number(semester)) && (
              <option value={semester}>Semester {semester}</option>
            )}
            {semesters.map((sem) => (
              <option key={sem} value={String(sem)}>
                Semester {sem}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              aria-label="Filter by fee status"
              value={feeStatus}
              onChange={(e) => {
                setPage(1);
                setUseCursorNext(false);
                setFeeStatus(e.target.value as '' | FeeStatus);
              }}
              className="flex-1 px-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
            >
              <option value="">All Fees</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="pending">Pending</option>
              <option value="overdue">Overdue</option>
            </select>

            <select
              aria-label="Sort students"
              value={sortBy}
              onChange={(e) => {
                setPage(1);
                setUseCursorNext(false);
                setSortBy(e.target.value);
              }}
              className="flex-1 px-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm"
            >
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
              <option value="cgpa_desc">Highest CGPA</option>
              <option value="roll_asc">Roll Number</option>
              <option value="attendance_asc">Lowest Attendance</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setUseCursorNext(false);
              setMaxAttendancePct((v) => (v === 75 ? null : 75));
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
              maxAttendancePct !== null ? 'cos-alert-warning' : 'cos-border cos-surface-muted cos-text-muted hover:cos-text'
            }`}
          >
            {maxAttendancePct !== null && maxAttendancePct !== 75
              ? `Attendance < ${maxAttendancePct}%`
              : 'Attendance Below 75%'}
          </button>
          {maxAttendancePct !== null && (
            <span className="text-[11px] cos-text-muted">
              Server-side filter active: showing students with attendance &lt; {maxAttendancePct}% (25/page)
            </span>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {fetchError && (
        <div className="p-4 rounded-xl border cos-alert-danger text-xs font-medium">
          Database query error: {fetchError}
        </div>
      )}

      {/* Data Table */}
      <div className="cos-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="cos-surface-muted border-b cos-border text-xs uppercase cos-text-muted">
              <tr>
                <th className="px-4 py-3">Roll No</th>
                <th className="px-4 py-3">Full Name</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Semester</th>
                <th className="px-4 py-3">CGPA</th>
                <th className="px-4 py-3">Attendance</th>
                <th className="px-4 py-3">Fee Status</th>
                {role === 'college_admin' && <th className="px-4 py-3 text-right">Edit</th>}
              </tr>
            </thead>
            <tbody className="divide-y cos-border">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center cos-text-muted text-sm">
                    Querying indexed Postgres student partition…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center cos-text-muted text-sm">
                    No matching student records found.
                  </td>
                </tr>
              ) : (
                rows.map((stu) => (
                  <tr key={stu.id} className="hover:opacity-90">
                    <td className="px-4 py-3 font-mono-code text-xs cos-primary-text font-semibold">
                      {stu.roll_number}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold">{stu.full_name}</div>
                      <div className="text-xs cos-text-muted">{stu.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{stu.branch}</td>
                    <td className="px-4 py-3 text-xs font-mono-code">Sem {stu.semester}</td>
                    <td className="px-4 py-3 font-mono-code font-semibold">{Number(stu.cgpa).toFixed(2)}</td>
                    <td className="px-4 py-3 font-mono-code text-xs">{Number(stu.attendance_pct).toFixed(1)}%</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                          stu.fee_status === 'paid'
                            ? 'cos-badge-success'
                            : stu.fee_status === 'partial'
                            ? 'cos-badge-warning'
                            : stu.fee_status === 'overdue'
                            ? 'cos-badge-danger'
                            : 'cos-badge-info'
                        }`}
                      >
                        {stu.fee_status}
                      </span>
                    </td>
                    {role === 'college_admin' && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(stu)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cos-border cos-surface-muted text-xs font-medium hover:opacity-90 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStudent(stu)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cos-border cos-surface-muted cos-danger-text text-xs font-medium hover:opacity-90 cursor-pointer"
                            title={`Delete ${stu.full_name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="px-4 py-3 border-t cos-border flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="cos-text-muted">
            Page <strong>{page}</strong> of <strong>{totalPages.toLocaleString()}</strong> ({totalCount.toLocaleString()} total)
          </div>

          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => {
                setUseCursorNext(false);
                setPage((p) => Math.max(1, p - 1));
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>

            <input
              type="number"
              min={1}
              max={totalPages}
              aria-label="Page number"
              value={page}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val >= 1 && val <= totalPages) {
                  setUseCursorNext(false);
                  setPage(val);
                }
              }}
              className="w-16 px-2 py-1 rounded-lg border cos-border cos-surface-muted text-center font-mono-code"
              title="Jump to page"
            />

            <button
              disabled={page >= totalPages}
              onClick={handleCursorNext}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              Next {sortBy === 'name_asc' && maxAttendancePct === null ? '(Keyset)' : ''} <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Add Student Modal */}
      <ModalDialog
        open={showAddModal}
        title="Enroll New Student"
        closeLabel="Close add student modal"
        onClose={() => setShowAddModal(false)}
      >
            {actionError && (
              <div role="alert" className="p-3 rounded border cos-alert-danger text-xs">
                {actionError}
              </div>
            )}
            <form onSubmit={handleCreateStudent} className="space-y-4">
              <fieldset className="space-y-3 border-t cos-border pt-3">
                <legend className="text-xs font-semibold uppercase tracking-wider cos-primary-text px-1">
                  Identity
                </legend>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="enroll-full-name" className="block text-xs font-medium cos-text">
                      Full Name <span className="cos-danger-text">*</span>
                    </label>
                    <input
                      id="enroll-full-name"
                      required
                      placeholder="e.g. Aarav Sharma"
                      value={newStu.full_name}
                      onChange={(e) => setNewStu({ ...newStu, full_name: e.target.value })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="enroll-roll-number" className="block text-xs font-medium cos-text">
                      Roll Number <span className="cos-danger-text">*</span>
                    </label>
                    <input
                      id="enroll-roll-number"
                      required
                      placeholder="e.g. AIT-2026-88001"
                      value={newStu.roll_number}
                      onChange={(e) => setNewStu({ ...newStu, roll_number: e.target.value })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm font-mono-code"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label htmlFor="enroll-email" className="block text-xs font-medium cos-text">
                      Institutional Email <span className="cos-danger-text">*</span>
                    </label>
                    <input
                      id="enroll-email"
                      required
                      type="email"
                      placeholder="e.g. aarav.sharma@college.edu"
                      value={newStu.email}
                      onChange={(e) => setNewStu({ ...newStu, email: e.target.value })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset className="space-y-3 border-t cos-border pt-3">
                <legend className="text-xs font-semibold uppercase tracking-wider cos-primary-text px-1">
                  Academic
                </legend>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="enroll-branch" className="block text-xs font-medium cos-text">
                      Branch / Department <span className="cos-danger-text">*</span>
                    </label>
                    <input
                      id="enroll-branch"
                      required
                      placeholder="e.g. Computer Science"
                      value={newStu.branch}
                      onChange={(e) => setNewStu({ ...newStu, branch: e.target.value })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="enroll-year" className="block text-xs font-medium cos-text">
                      Enrollment Year <span className="cos-danger-text">*</span>
                    </label>
                    <input
                      id="enroll-year"
                      required
                      type="number"
                      placeholder="e.g. 2026"
                      value={newStu.enrollment_year}
                      onChange={(e) => setNewStu({ ...newStu, enrollment_year: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="enroll-semester" className="block text-xs font-medium cos-text">
                      Semester <span className="cos-danger-text">*</span>
                    </label>
                    <input
                      id="enroll-semester"
                      required
                      type="number"
                      min={1}
                      max={12}
                      placeholder="e.g. 1"
                      value={newStu.semester}
                      onChange={(e) => setNewStu({ ...newStu, semester: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset className="space-y-3 border-t cos-border pt-3">
                <legend className="text-xs font-semibold uppercase tracking-wider cos-primary-text px-1">
                  Login
                </legend>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newStu.create_login}
                    onChange={(e) => setNewStu({ ...newStu, create_login: e.target.checked })}
                  />
                  Create a login for this student
                </label>
                {newStu.create_login && (
                  <div className="space-y-1">
                    <label htmlFor="enroll-password" className="block text-xs font-medium cos-text">
                      Temporary Password
                    </label>
                    <input
                      id="enroll-password"
                      type="password"
                      minLength={10}
                      placeholder="Minimum 10 characters (leave blank to auto-generate)"
                      value={newStu.password}
                      onChange={(e) => setNewStu({ ...newStu, password: e.target.value })}
                      className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                    />
                  </div>
                )}
              </fieldset>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded border cos-border text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded cos-primary-bg text-xs font-semibold cursor-pointer"
                >
                  {submitting ? 'Creating…' : 'Create Student'}
                </button>
              </div>
            </form>
      </ModalDialog>

      {/* Edit Student Modal */}
      <ModalDialog
        open={Boolean(editingStudent)}
        title={editingStudent ? `Edit Student (${editingStudent.roll_number})` : ''}
        closeLabel="Close edit student modal"
        onClose={() => setEditingStudent(null)}
      >
            {actionError && (
              <div role="alert" className="p-3 rounded border cos-alert-danger text-xs">
                {actionError}
              </div>
            )}
            <form onSubmit={handleUpdateStudent} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="edit-full-name" className="block text-xs font-medium cos-text">
                    Full Name <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="edit-full-name"
                    required
                    placeholder="e.g. Aarav Sharma"
                    value={editStu.full_name}
                    onChange={(e) => setEditStu({ ...editStu, full_name: e.target.value })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-branch" className="block text-xs font-medium cos-text">
                    Branch / Department <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="edit-branch"
                    required
                    placeholder="e.g. Computer Science"
                    value={editStu.branch}
                    onChange={(e) => setEditStu({ ...editStu, branch: e.target.value })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-semester" className="block text-xs font-medium cos-text">
                    Semester <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="edit-semester"
                    type="number"
                    min={1}
                    max={12}
                    required
                    placeholder="e.g. 3"
                    value={editStu.semester}
                    onChange={(e) => setEditStu({ ...editStu, semester: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-cgpa" className="block text-xs font-medium cos-text">
                    CGPA (0–4) <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="edit-cgpa"
                    type="number"
                    step="0.01"
                    min={0}
                    max={4}
                    required
                    placeholder="e.g. 3.45"
                    value={editStu.cgpa}
                    onChange={(e) => setEditStu({ ...editStu, cgpa: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-attendance" className="block text-xs font-medium cos-text">
                    Attendance % <span className="cos-danger-text">*</span>
                  </label>
                  <input
                    id="edit-attendance"
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    required
                    placeholder="e.g. 82.5"
                    value={editStu.attendance_pct}
                    onChange={(e) => setEditStu({ ...editStu, attendance_pct: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-fee-status" className="block text-xs font-medium cos-text">
                    Fee Status <span className="cos-danger-text">*</span>
                  </label>
                  <select
                    id="edit-fee-status"
                    value={editStu.fee_status}
                    onChange={(e) => setEditStu({ ...editStu, fee_status: e.target.value as FeeStatus })}
                    className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
                  >
                    <option value="paid">Paid</option>
                    <option value="partial">Partial</option>
                    <option value="pending">Pending</option>
                    <option value="overdue">Overdue</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 rounded-xl border cos-border text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
                >
                  {submitting ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
      </ModalDialog>

      {/* CSV Bulk Import Modal */}
      <ModalDialog
        open={showCsvModal}
        title={
          <>
            <FileSpreadsheet className="h-5 w-5 cos-secondary-text" /> Bulk Student CSV Import
          </>
        }
        closeLabel="Close CSV import modal"
        maxWidthClass="max-w-xl"
        onClose={() => setShowCsvModal(false)}
      >
            <p className="text-xs cos-text-muted">
              Rows are Zod-validated on both client and Edge Function, batch-inserted into your college partition, and logged in the immutable audit trail.
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cos-border text-xs font-medium cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Download Sample CSV
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg cos-primary-bg text-xs font-semibold cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Select CSV File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => handleCsvFile(e.target.files?.[0])}
                />
              </label>
            </div>

            {csvRows.length > 0 && (
              <div className="p-3 rounded-xl cos-surface-muted border cos-border text-xs space-y-1">
                <div className="font-semibold">
                  Parsed {csvRows.length.toLocaleString()} rows ready for server-side import.
                </div>
                {csvValidationErrs.length > 0 && (
                  <div className="cos-warning-text space-y-0.5">
                    {csvValidationErrs.map((e, i) => (
                      <div key={i}>{e}</div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {actionError && (
              <div className="p-3 rounded-xl border cos-alert-danger text-xs">
                {actionError}
              </div>
            )}

            {csvReport && (
              <div className="p-3.5 rounded-xl border cos-alert-success text-xs space-y-1.5">
                <div className="font-bold cos-success-text flex items-center gap-1.5">
                  <FileSpreadsheet className="h-4 w-4" /> Import Complete & Audited
                </div>
                <div>
                  Submitted: <strong>{csvReport.submitted}</strong> • Inserted:{' '}
                  <strong>{csvReport.inserted}</strong> • Duplicates Skipped:{' '}
                  <strong>{csvReport.duplicates_skipped}</strong> • Invalid:{' '}
                  <strong>{csvReport.invalid}</strong>
                </div>
                {csvReport.errors.length > 0 && (
                  <div className="pt-1 space-y-0.5 cos-warning-text">
                    {csvReport.errors.slice(0, 5).map((e, i) => (
                      <div key={i}>
                        Row {e.row}: {e.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="px-4 py-2 rounded-xl border cos-border text-xs"
              >
                Close
              </button>
              <button
                type="button"
                disabled={submitting || csvRows.length === 0}
                onClick={handleBulkUpload}
                className="px-4 py-2 rounded-xl cos-secondary-bg text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Importing Batch…' : `Import ${csvRows.length} Rows`}
              </button>
            </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(confirmDeleteStudent)}
        title="Delete Student"
        message={
          confirmDeleteStudent
            ? `Delete student ${confirmDeleteStudent.full_name} (${confirmDeleteStudent.roll_number}) and revoke their login access? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Student"
        busy={deletingStudent}
        onCancel={() => setConfirmDeleteStudent(null)}
        onConfirm={executeDeleteStudent}
      />
    </div>
  );
};
