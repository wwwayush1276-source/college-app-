import React, { useCallback, useEffect, useState } from 'react';
import { CheckSquare, ChevronLeft, ChevronRight, Save } from 'lucide-react';
import { Target75Calculator } from '../components/portals/Target75Calculator';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { supabase } from '../lib/supabase';
import type { AttendanceStatus, CourseRecord } from '../types/domain';

interface RosterRow {
  student_id: string;
  roll_number: string;
  full_name: string;
}

interface StudentAttRow {
  id: string;
  session_date: string;
  status: AttendanceStatus;
  courses?: { code: string; title: string } | null;
}

const PAGE_SIZE = 25;

export const AttendancePage: React.FC = () => {
  const { tenant } = useTenant();
  const { role, user, logAuditEvent } = useAuth();

  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterTotalCount, setRosterTotalCount] = useState(0);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [studentRecords, setStudentRecords] = useState<StudentAttRow[]>([]);
  const [studentPct, setStudentPct] = useState<number | null>(null);
  const [exactAttendedCount, setExactAttendedCount] = useState<number | null>(null);
  const [exactHeldCount, setExactHeldCount] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const loadStudentAttendance = useCallback(async () => {
    if (!tenant || !user || role !== 'student') return;
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const [{ data, count }, { data: stuData }, { count: attendedCnt }, { count: heldCnt }] = await Promise.all([
      supabase
        .from('attendance_logs')
        .select('id, session_date, status, courses(code, title)', { count: 'exact' })
        .order('session_date', { ascending: false })
        .range(from, to),
      supabase.from('students').select('attendance_pct').eq('user_id', user.id).maybeSingle(),
      supabase
        .from('attendance_logs')
        .select('id', { count: 'exact', head: true })
        .in('status', ['present', 'late']),
      supabase
        .from('attendance_logs')
        .select('id', { count: 'exact', head: true })
        .neq('status', 'excused'),
    ]);
    setStudentRecords((data as unknown as StudentAttRow[]) ?? []);
    setTotalCount(count ?? 0);
    setStudentPct(stuData?.attendance_pct ?? null);
    setExactAttendedCount(attendedCnt ?? null);
    setExactHeldCount(heldCnt ?? null);
  }, [tenant, role, user, page]);

  useEffect(() => {
    loadStudentAttendance();
  }, [loadStudentAttendance]);

  const loadCourses = useCallback(async () => {
    if (!tenant || !user || role === 'student') return;
    let q = supabase.from('courses').select('*').order('code').range(0, 99);
    if (role === 'faculty') q = q.eq('faculty_id', user.id);
    const { data } = await q;
    const list = (data as CourseRecord[]) ?? [];
    setCourses(list);
    setSelectedCourseId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? ''));
  }, [tenant, role, user]);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  useEffect(() => {
    if (role === 'student' || !selectedCourseId) return;
    const loadRosterAndMarks = async () => {
      const from = (rosterPage - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data: enr, count } = await supabase
        .from('enrollments')
        .select('student_id, students(roll_number, full_name)', { count: 'exact' })
        .eq('course_id', selectedCourseId)
        .order('student_id')
        .range(from, to);

      const rows: RosterRow[] = (enr ?? []).map((r: Record<string, unknown>) => {
        const stu = r.students as { roll_number?: string; full_name?: string } | null;
        return {
          student_id: String(r.student_id),
          roll_number: stu?.roll_number ?? '',
          full_name: stu?.full_name ?? '',
        };
      });
      setRoster(rows);
      setRosterTotalCount(count ?? 0);

      const initialMarks: Record<string, AttendanceStatus> = {};
      rows.forEach((r) => (initialMarks[r.student_id] = 'present'));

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
          initialMarks[rec.student_id] = rec.status;
        });
      }
      setMarks(initialMarks);
    };
    loadRosterAndMarks();
  }, [role, selectedCourseId, sessionDate, rosterPage]);

  const handleSaveAttendance = async () => {
    if (!tenant || !user || !selectedCourseId || roster.length === 0) return;
    setSaving(true);
    setSavedMsg(null);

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

    setSaving(false);
    if (error) {
      setSavedMsg(`Error: ${error.message}`);
      return;
    }

    await logAuditEvent({
      action: 'ATTENDANCE_MARKED',
      targetType: 'course',
      targetId: selectedCourseId,
      metadata: { session_date: sessionDate, count: payload.length },
      tenantId: tenant.id,
    });
    setSavedMsg(`Saved attendance for ${payload.length} enrolled students.`);
  };

  if (role === 'student') {
    const heldRecords = studentRecords.filter((r) => r.status !== 'excused');
    const presentRecords = heldRecords.filter((r) => r.status === 'present' || r.status === 'late');
    const logRate =
      exactHeldCount !== null && exactAttendedCount !== null
        ? exactHeldCount > 0
          ? Math.round((exactAttendedCount / exactHeldCount) * 100)
          : 100
        : heldRecords.length
        ? Math.round((presentRecords.length / heldRecords.length) * 100)
        : 100;
    const displayRate = studentPct !== null ? Number(studentPct).toFixed(1) : String(logRate);

    return (
      <div className="space-y-6">
        <div className="cos-card p-5 flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold flex items-center gap-2">
              <CheckSquare className="h-6 w-6 cos-primary-text" /> My Attendance Tracker
            </h1>
            <p className="text-xs cos-text-muted mt-1">Strictly scoped to your personal student record</p>
          </div>
          <div className="text-right">
            <div className="font-display text-2xl font-bold cos-secondary-text">{displayRate}%</div>
            <div className="text-xs cos-text-muted">Overall Rate</div>
          </div>
        </div>

        <Target75Calculator initialPct={studentPct ?? logRate} />

        <div className="cos-card overflow-hidden">
          <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="cos-surface-muted border-b cos-border text-xs uppercase cos-text-muted">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y cos-border">
              {studentRecords.map((rec) => (
                <tr key={rec.id}>
                  <td className="px-4 py-3 font-mono-code text-xs">{rec.session_date}</td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{rec.courses?.code}</span> — {rec.courses?.title}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize cos-surface-muted">
                      {rec.status}
                    </span>
                  </td>
                </tr>
              ))}
              {studentRecords.length === 0 && (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center cos-text-muted text-xs">
                    No attendance sessions recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          <div className="px-4 py-3 border-t cos-border flex items-center justify-between text-xs">
            <span className="cos-text-muted">
              Page <strong>{page}</strong> of <strong>{Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}</strong> ({totalCount.toLocaleString()} sessions)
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
                disabled={page >= Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}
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
  }

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <CheckSquare className="h-6 w-6 cos-primary-text" /> Attendance Roll Call
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            {role === 'faculty' ? 'Course-scoped: mark attendance only for your assigned courses.' : 'Institution attendance management.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <select
            aria-label="Select course"
            value={selectedCourseId}
            onChange={(e) => {
              setRosterPage(1);
              setSelectedCourseId(e.target.value);
            }}
            className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Attendance session date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            className="px-3 py-2 rounded-xl border cos-border cos-surface-muted text-sm"
          />
          <button
            onClick={handleSaveAttendance}
            disabled={saving || roster.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save Roll'}
          </button>
        </div>
      </div>

      {savedMsg && <div className="cos-card p-3 text-xs font-semibold cos-secondary-text">{savedMsg}</div>}

      <div className="cos-card overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead className="cos-surface-muted border-b cos-border text-xs uppercase cos-text-muted">
            <tr>
              <th className="px-4 py-3">Student ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y cos-border">
            {roster.map((stu) => (
              <tr key={stu.student_id}>
                <td className="px-4 py-3 font-mono-code text-xs cos-primary-text">{stu.roll_number}</td>
                <td className="px-4 py-3 font-medium">{stu.full_name}</td>
                <td className="px-4 py-3">
                  <div className="flex gap-1.5">
                    {(['present', 'late', 'absent', 'excused'] as AttendanceStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setMarks({ ...marks, [stu.student_id]: st })}
                        className={`px-2.5 py-1 rounded-lg text-xs capitalize border transition cursor-pointer ${
                          marks[stu.student_id] === st
                            ? 'cos-primary-bg border-transparent font-semibold'
                            : 'cos-border cos-surface-muted opacity-70'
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
                <td colSpan={3} className="px-4 py-8 text-center cos-text-muted text-xs">
                  No enrolled students in this course yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="px-4 py-3 border-t cos-border flex items-center justify-between text-xs">
          <span className="cos-text-muted">
            Page <strong>{rosterPage}</strong> of <strong>{Math.max(1, Math.ceil(rosterTotalCount / PAGE_SIZE))}</strong> ({rosterTotalCount.toLocaleString()} enrolled)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={rosterPage <= 1}
              onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border cos-border disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={rosterPage >= Math.max(1, Math.ceil(rosterTotalCount / PAGE_SIZE))}
              onClick={() => setRosterPage((p) => p + 1)}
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
