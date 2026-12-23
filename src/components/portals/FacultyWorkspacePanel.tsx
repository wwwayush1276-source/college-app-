import React, { useCallback, useEffect, useState } from 'react';
import { Check, CheckSquare, ChevronLeft, ChevronRight, Megaphone, Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { NoticeEventFormSchema } from '../../lib/schemas';
import { supabase } from '../../lib/supabase';
import type { AttendanceStatus, CourseRecord, NoticeKind, TenantBranding } from '../../types/domain';
import { AtRiskStudentsPanel } from './AtRiskStudentsPanel';

interface FacultyStudentRow {
  student_id: string;
  roll_number: string;
  full_name: string;
  branch: string;
  semester: number;
}

export const FacultyWorkspacePanel: React.FC<{
  tenant: TenantBranding;
  onNoticePublished?: () => void;
}> = ({ tenant, onNoticePublished }) => {
  const { user, profile, logAuditEvent } = useAuth();

  // Bulk Attendance State
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [semesterFilter, setSemesterFilter] = useState('');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterTotalCount, setRosterTotalCount] = useState(0);
  const [roster, setRoster] = useState<FacultyStudentRow[]>([]);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [savingAtt, setSavingAtt] = useState(false);
  const [attMsg, setAttMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Targeted Notice Broadcaster State
  const [noticeForm, setNoticeForm] = useState({
    kind: 'notice' as NoticeKind,
    category: 'Computer Science',
    title: '',
    body: '',
    is_pinned: false,
  });
  const [sendingNotice, setSendingNotice] = useState(false);
  const [noticeMsg, setNoticeMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('courses')
      .select('*')
      .eq('faculty_id', user.id)
      .order('code')
      .range(0, 99)
      .then(({ data }) => {
        const list = (data as CourseRecord[]) ?? [];
        setCourses(list);
        setSelectedCourseId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? ''));
      });
  }, [user]);

  const ROSTER_PAGE_SIZE = 25;

  const loadRoster = useCallback(async () => {
    if (!selectedCourseId) {
      setRoster([]);
      setRosterTotalCount(0);
      return;
    }

    const from = (rosterPage - 1) * ROSTER_PAGE_SIZE;
    const to = from + ROSTER_PAGE_SIZE - 1;
    const useInnerJoin = Boolean(branchFilter || semesterFilter);

    let enrQuery = supabase
      .from('enrollments')
      .select(
        useInnerJoin
          ? 'student_id, students!inner(roll_number, full_name, branch, semester)'
          : 'student_id, students(roll_number, full_name, branch, semester)',
        { count: 'exact' }
      )
      .eq('course_id', selectedCourseId)
      .order('student_id')
      .range(from, to);

    if (branchFilter) enrQuery = enrQuery.eq('students.branch', branchFilter);
    if (semesterFilter) enrQuery = enrQuery.eq('students.semester', Number(semesterFilter));

    const { data: enr, count, error: enrErr } = await enrQuery;
    if (enrErr) {
      setAttMsg({ type: 'err', text: enrErr.message });
      return;
    }

    const rows: FacultyStudentRow[] = (enr ?? []).map((r: Record<string, unknown>) => {
      const s = r.students as {
        roll_number?: string;
        full_name?: string;
        branch?: string;
        semester?: number;
      } | null;
      return {
        student_id: String(r.student_id),
        roll_number: s?.roll_number ?? '',
        full_name: s?.full_name ?? '',
        branch: s?.branch ?? '',
        semester: Number(s?.semester ?? 1),
      };
    });

    setRoster(rows);
    setRosterTotalCount(count ?? 0);

    const init: Record<string, AttendanceStatus> = {};
    rows.forEach((r) => (init[r.student_id] = 'present'));

    if (rows.length > 0) {
      const { data: existing } = await supabase
        .from('attendance_logs')
        .select('student_id, status')
        .eq('course_id', selectedCourseId)
        .eq('session_date', sessionDate)
        .in(
          'student_id',
          rows.map((r) => r.student_id)
        );
      (existing ?? []).forEach((rec: { student_id: string; status: AttendanceStatus }) => {
        init[rec.student_id] = rec.status;
      });
    }
    setMarks(init);
  }, [selectedCourseId, sessionDate, branchFilter, semesterFilter, rosterPage]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const setAllStatus = (st: AttendanceStatus) => {
    const next: Record<string, AttendanceStatus> = {};
    roster.forEach((r) => (next[r.student_id] = st));
    setMarks(next);
  };

  const handleBatchSubmitAttendance = async () => {
    if (!user || !selectedCourseId || roster.length === 0) return;
    setSavingAtt(true);
    setAttMsg(null);

    const payload = roster.map((r) => ({
      college_id: tenant.id,
      course_id: selectedCourseId,
      student_id: r.student_id,
      session_date: sessionDate,
      status: marks[r.student_id] ?? 'present',
      marked_by: user.id,
    }));

    const { error } = await supabase
      .from('attendance_logs')
      .upsert(payload, { onConflict: 'college_id,course_id,student_id,session_date' });

    setSavingAtt(false);
    if (error) {
      setAttMsg({ type: 'err', text: error.message });
      return;
    }

    await logAuditEvent({
      action: 'ATTENDANCE_BATCH_MARKED',
      targetType: 'course',
      targetId: selectedCourseId,
      metadata: { session_date: sessionDate, students_count: payload.length },
      tenantId: tenant.id,
    });
    setAttMsg({ type: 'ok', text: `Batch attendance saved for ${payload.length} student(s).` });
  };

  const handleBroadcastNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setNoticeMsg(null);

    const parsed = NoticeEventFormSchema.safeParse(noticeForm);
    if (!parsed.success) {
      setNoticeMsg({ type: 'err', text: parsed.error.issues.map((i) => i.message).join('; ') });
      return;
    }

    setSendingNotice(true);
    const { error } = await supabase.from('notices').insert({
      college_id: tenant.id,
      kind: parsed.data.kind,
      category: parsed.data.category,
      title: parsed.data.title,
      body: parsed.data.body,
      is_pinned: parsed.data.is_pinned,
      created_by: user.id,
      author_name: profile?.full_name ?? 'Faculty Member',
    });
    setSendingNotice(false);

    if (error) {
      setNoticeMsg({ type: 'err', text: error.message });
      return;
    }

    await logAuditEvent({
      action: 'NOTICE_BROADCAST',
      targetType: 'notice',
      metadata: { category: parsed.data.category, title: parsed.data.title },
      tenantId: tenant.id,
    });

    setNoticeForm({ kind: 'notice', category: 'Computer Science', title: '', body: '', is_pinned: false });
    setNoticeMsg({ type: 'ok', text: `Targeted notice broadcast to ${parsed.data.category}!` });
    onNoticePublished?.();
  };

  const branches = Array.from(new Set(courses.map((c) => c.branch)));
  const semesters = Array.from(new Set(courses.map((c) => c.semester))).sort((a, b) => a - b);

  return (
    <div className="grid lg:grid-cols-12 gap-6" data-testid="faculty-workspace-panel">
      {/* 1. Bulk Attendance Marker */}
      <div className="lg:col-span-7 cos-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-lg flex items-center gap-2">
              <CheckSquare className="h-5 w-5 cos-primary-text" /> Bulk Attendance Marker
            </h2>
            <p className="text-xs cos-text-muted">Filter by Subject, Branch & Semester → fast batch submit</p>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setAllStatus('present')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cos-badge-success cursor-pointer"
            >
              All Present
            </button>
            <button
              type="button"
              onClick={() => setAllStatus('absent')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cos-badge-danger cursor-pointer"
            >
              All Absent
            </button>
          </div>
        </div>

        <div className="grid sm:grid-cols-4 gap-2.5">
          <select
            value={selectedCourseId}
            onChange={(e) => {
              setRosterPage(1);
              setSelectedCourseId(e.target.value);
            }}
            className="sm:col-span-2 px-3 py-2 rounded-xl border cos-border cos-surface-muted text-xs"
            aria-label="Select Subject"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <select
            value={branchFilter}
            onChange={(e) => {
              setRosterPage(1);
              setBranchFilter(e.target.value);
            }}
            className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-xs"
            aria-label="Filter Branch"
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select
            value={semesterFilter}
            onChange={(e) => {
              setRosterPage(1);
              setSemesterFilter(e.target.value);
            }}
            className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-xs"
            aria-label="Filter Semester"
          >
            <option value="">All Sem</option>
            {semesters.map((s) => (
              <option key={s} value={String(s)}>
                Sem {s}
              </option>
            ))}
          </select>
        </div>

        {attMsg && (
          <div className={`p-3 rounded-xl border text-xs font-medium ${attMsg.type === 'ok' ? 'cos-alert-success' : 'cos-alert-danger'}`}>
            {attMsg.text}
          </div>
        )}

        <div className="overflow-x-auto border cos-border rounded-xl">
          <table className="w-full text-left text-xs">
            <thead className="cos-surface-muted border-b cos-border uppercase cos-text-muted">
              <tr>
                <th className="px-3 py-2.5">Student</th>
                <th className="px-3 py-2.5">Branch / Sem</th>
                <th className="px-3 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y cos-border">
              {roster.map((stu) => (
                <tr key={stu.student_id}>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold">{stu.full_name}</div>
                    <div className="font-mono-code text-[11px] cos-primary-text">{stu.roll_number}</div>
                  </td>
                  <td className="px-3 py-2.5 cos-text-muted">
                    {stu.branch} • Sem {stu.semester}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex gap-1">
                      {(['present', 'absent', 'late'] as AttendanceStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setMarks({ ...marks, [stu.student_id]: st })}
                          className={`px-2 py-1 rounded-lg capitalize border cursor-pointer ${
                            marks[stu.student_id] === st
                              ? 'cos-primary-bg border-transparent font-semibold'
                              : 'cos-border cos-surface-muted opacity-75'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {roster.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center cos-text-muted">
                    No enrolled students matched these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="cos-text-muted">
            Page <strong>{rosterPage}</strong> of <strong>{Math.max(1, Math.ceil(rosterTotalCount / ROSTER_PAGE_SIZE))}</strong> ({rosterTotalCount.toLocaleString()} enrolled)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={rosterPage <= 1}
              onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={rosterPage >= Math.max(1, Math.ceil(rosterTotalCount / ROSTER_PAGE_SIZE))}
              onClick={() => setRosterPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <input
            type="date"
            aria-label="Attendance session date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border cos-border cos-surface-muted text-xs"
          />
          <button
            type="button"
            disabled={savingAtt || roster.length === 0}
            onClick={handleBatchSubmitAttendance}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {savingAtt ? 'Submitting…' : `Batch Submit (${roster.length})`}
          </button>
        </div>
      </div>

      {/* 2. Targeted Notice Broadcaster */}
      <form onSubmit={handleBroadcastNotice} className="lg:col-span-5 cos-card p-5 space-y-4">
        <div>
          <h2 className="font-display font-bold text-lg flex items-center gap-2">
            <Megaphone className="h-5 w-5 cos-secondary-text" /> Targeted Notice Broadcaster
          </h2>
          <p className="text-xs cos-text-muted">Zod-validated bulletin scoped to target branch or campus-wide</p>
        </div>

        {noticeMsg && (
          <div className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${noticeMsg.type === 'ok' ? 'cos-alert-success' : 'cos-alert-danger'}`}>
            <Check className="h-3.5 w-3.5 shrink-0" /> {noticeMsg.text}
          </div>
        )}

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="fw-notice-kind" className="block text-xs font-medium cos-text">
                Type <span className="cos-danger-text">*</span>
              </label>
              <select
                id="fw-notice-kind"
                value={noticeForm.kind}
                onChange={(e) => setNoticeForm({ ...noticeForm, kind: e.target.value as NoticeKind })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
              >
                <option value="notice">Official Notice</option>
                <option value="announcement">Announcement</option>
                <option value="event">Academic Event</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="fw-notice-category" className="block text-xs font-medium cos-text">
                Target Branch <span className="cos-danger-text">*</span>
              </label>
              <input
                id="fw-notice-category"
                required
                placeholder="e.g. Computer Science"
                value={noticeForm.category}
                onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-xs"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="fw-notice-title" className="block text-xs font-medium cos-text">
              Headline <span className="cos-danger-text">*</span>
            </label>
            <input
              id="fw-notice-title"
              required
              placeholder="e.g. Lab Assessment Rescheduled to Friday"
              value={noticeForm.title}
              onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="fw-notice-body" className="block text-xs font-medium cos-text">
              Details <span className="cos-danger-text">*</span>
            </label>
            <textarea
              id="fw-notice-body"
              required
              rows={4}
              placeholder="e.g. Submit lab reports before 4:00 PM in Turing Hall 204."
              value={noticeForm.body}
              onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })}
              className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={noticeForm.is_pinned}
              onChange={(e) => setNoticeForm({ ...noticeForm, is_pinned: e.target.checked })}
            />
            Pin notice to top of student feeds
          </label>
        </div>

        <button
          type="submit"
          disabled={sendingNotice}
          className="w-full py-2.5 rounded-xl cos-secondary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          {sendingNotice ? 'Broadcasting…' : 'Broadcast Targeted Notice'}
        </button>
      </form>

      <div className="lg:col-span-12">
        <AtRiskStudentsPanel subtitle="Scoped automatically by RLS to students enrolled in your assigned courses" />
      </div>
    </div>
  );
};
