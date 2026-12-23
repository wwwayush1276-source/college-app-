import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, CalendarClock, ChevronRight, Plus, UserPlus, Users } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { useAITelemetry } from '../context/AITelemetryContext';
import { CourseFormSchema } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import { ModalDialog } from '../components/ModalDialog';
import { Toast, type ToastState } from '../components/Toast';
import type { CourseRecord, StudentRecord, UserProfile } from '../types/domain';

export const CoursesPage: React.FC = () => {
  const { tenant } = useTenant();
  const { role, user, logAuditEvent } = useAuth();
  const { judgeMode } = useAITelemetry();
  const location = useLocation();
  const basePrefix = tenant
    ? location.pathname.startsWith('/c/')
      ? `/c/${tenant.slug}`
      : `/${tenant.slug}`
    : '';
  const isPwHub = tenant?.layout_preset === 'edtech_pw';

  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [facultyList, setFacultyList] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [enrollCourse, setEnrollCourse] = useState<CourseRecord | null>(null);
  const [studentSearch, setStudentSearch] = useState('');
  const [foundStudents, setFoundStudents] = useState<StudentRecord[]>([]);
  const [enrolledStudentIds, setEnrolledStudentIds] = useState<string[]>([]);
  const [enrollingStudentId, setEnrollingStudentId] = useState<string | null>(null);
  const [enrollErr, setEnrollErr] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [form, setForm] = useState({
    code: '',
    title: '',
    branch: 'Computer Science',
    credits: 3,
    semester: 1,
    faculty_id: '',
    room: '',
    description: '',
  });

  const loadCourses = useCallback(async () => {
    if (!tenant) return;
    setLoading(true);
    let q = supabase
      .from('courses')
      .select('*, faculty:profiles!courses_faculty_id_fkey(full_name, email)')
      .order('code', { ascending: true })
      .range(0, 99);

    if (role === 'faculty' && user) {
      q = q.eq('faculty_id', user.id);
    }

    const [{ data: cData, error: cErr }, { data: fData, error: fErr }] = await Promise.all([
      q,
      supabase.from('profiles').select('*').eq('role', 'faculty').range(0, 99),
    ]);

    if (cErr || fErr) {
      setErrMsg(cErr?.message ?? fErr?.message ?? 'Failed to load courses');
      setLoading(false);
      return;
    }

    setErrMsg(null);
    setCourses((cData as CourseRecord[]) ?? []);
    setFacultyList((fData as UserProfile[]) ?? []);
    setLoading(false);
  }, [tenant, role, user]);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;
    setErrMsg(null);
    const parsed = CourseFormSchema.safeParse(form);
    if (!parsed.success) {
      setErrMsg(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    const { data, error } = await supabase
      .from('courses')
      .insert({
        college_id: tenant.id,
        code: parsed.data.code.toUpperCase(),
        title: parsed.data.title,
        branch: parsed.data.branch,
        credits: parsed.data.credits,
        semester: parsed.data.semester,
        faculty_id: parsed.data.faculty_id || null,
        room: parsed.data.room || null,
        description: parsed.data.description || null,
      })
      .select()
      .single();

    if (error) {
      setErrMsg(error.message);
      return;
    }

    await logAuditEvent({
      action: 'COURSE_CREATED',
      targetType: 'course',
      targetId: data.id,
      metadata: { code: data.code },
      tenantId: tenant.id,
    });

    setShowCreate(false);
    setForm({ code: '', title: '', branch: 'Computer Science', credits: 3, semester: 1, faculty_id: '', room: '', description: '' });
    loadCourses();
  };

  useEffect(() => {
    if (!enrollCourse || studentSearch.trim().length < 2) {
      setFoundStudents([]);
      setEnrolledStudentIds([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('search_students_paginated', {
        p_search: studentSearch.trim(),
        p_page: 1,
        p_page_size: 8,
        p_max_attendance_pct: null,
      });
      if (cancelled) return;
      const items = (data?.items as StudentRecord[]) ?? [];
      setFoundStudents(items);
      if (items.length === 0) {
        setEnrolledStudentIds([]);
        return;
      }
      const { data: existingRows } = await supabase
        .from('enrollments')
        .select('student_id')
        .eq('course_id', enrollCourse.id)
        .in(
          'student_id',
          items.map((s) => s.id)
        );
      if (cancelled) return;
      setEnrolledStudentIds((existingRows ?? []).map((r: { student_id: string }) => r.student_id));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enrollCourse, studentSearch]);

  const enrollStudent = async (studentId: string) => {
    if (!tenant || !enrollCourse || enrollingStudentId) return;
    setEnrollingStudentId(studentId);
    setEnrollErr(null);

    try {
      const { error } = await supabase.from('enrollments').insert({
        college_id: tenant.id,
        course_id: enrollCourse.id,
        student_id: studentId,
      });
      if (error) {
        const isDuplicate =
          error.code === '23505' ||
          error.message.includes('uq_enrollments_college_course_student') ||
          error.message.toLowerCase().includes('duplicate key');
        if (isDuplicate) {
          setEnrolledStudentIds((prev) => (prev.includes(studentId) ? prev : [...prev, studentId]));
          const msg = `This student is already enrolled in ${enrollCourse.code}.`;
          setEnrollErr(msg);
          setToast({ message: msg, tone: 'error' });
        } else {
          setEnrollErr(error.message);
        }
        return;
      }

      setEnrolledStudentIds((prev) => (prev.includes(studentId) ? prev : [...prev, studentId]));
      await logAuditEvent({
        action: 'STUDENT_ENROLLED',
        targetType: 'enrollment',
        targetId: enrollCourse.id,
        metadata: { student_id: studentId, course_code: enrollCourse.code },
        tenantId: tenant.id,
      });
      setErrMsg(null);
      setToast({ message: 'Student enrolled successfully.', tone: 'success' });
    } finally {
      setEnrollingStudentId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <BookOpen className="h-6 w-6 cos-primary-text" />
            {role === 'faculty' ? 'My Assigned Courses' : 'Courses & Enrollment'}
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            {role === 'faculty'
              ? 'Courses assigned to you this semester.'
              : judgeMode
              ? 'Tenant-isolated academic catalog & course rosters.'
              : 'Academic course catalog and student rosters.'}
          </p>
        </div>

        {role === 'college_admin' && (
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New Course
          </button>
        )}
      </div>

      {errMsg && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs">{errMsg}</div>
      )}

      {showCreate && role === 'college_admin' && (
        <form onSubmit={handleCreate} className="cos-card p-5 space-y-4">
          <div className="font-display font-bold text-sm">Create Course</div>
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="course-code" className="block text-xs font-medium cos-text">
                Course Code <span className="cos-danger-text">*</span>
              </label>
              <input
                id="course-code"
                required
                placeholder="e.g. CS-415"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm font-mono-code"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="course-title" className="block text-xs font-medium cos-text">
                Course Title <span className="cos-danger-text">*</span>
              </label>
              <input
                id="course-title"
                required
                placeholder="e.g. Distributed Systems"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="course-branch" className="block text-xs font-medium cos-text">
                Branch / Department <span className="cos-danger-text">*</span>
              </label>
              <input
                id="course-branch"
                required
                placeholder="e.g. Computer Science"
                value={form.branch}
                onChange={(e) => setForm({ ...form, branch: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="course-credits" className="block text-xs font-medium cos-text">
                Credits <span className="cos-danger-text">*</span>
              </label>
              <input
                id="course-credits"
                type="number"
                min={1}
                max={8}
                required
                placeholder="e.g. 4"
                value={form.credits}
                onChange={(e) => setForm({ ...form, credits: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="course-faculty" className="block text-xs font-medium cos-text">
                Assigned Faculty
              </label>
              <select
                id="course-faculty"
                value={form.faculty_id}
                onChange={(e) => setForm({ ...form, faculty_id: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              >
                <option value="">Assign Faculty (Optional)</option>
                {facultyList.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="course-room" className="block text-xs font-medium cos-text">
                Room / Lab
              </label>
              <input
                id="course-room"
                placeholder="e.g. Turing Hall 204"
                value={form.room}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="course-description" className="block text-xs font-medium cos-text">
                Brief Description
              </label>
              <input
                id="course-description"
                placeholder="e.g. Consensus algorithms, replication, and fault tolerance"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-xl border cos-border text-xs">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold cursor-pointer">
              Save Course
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="cos-card p-8 text-center text-sm cos-text-muted">Loading courses…</div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((c) =>
            isPwHub && tenant ? (
              <div key={c.id} className="cos-card overflow-hidden flex flex-col justify-between">
                <div
                  className="p-4 cos-on-primary flex items-center justify-between gap-2"
                  style={{ backgroundColor: tenant.palette.primary }}
                >
                  <span className="font-mono-code text-xs font-bold px-2 py-0.5 rounded cos-header-pill">
                    {c.code}
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded cos-header-pill cos-tabular">
                    Sem {c.semester} · {c.credits} Credits
                  </span>
                </div>

                <div className="p-5 space-y-2.5 flex-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider cos-primary-text">
                    {c.branch}
                  </div>
                  <h3 className="font-display font-bold text-base leading-snug">{c.title}</h3>
                  <p className="text-xs cos-text-muted line-clamp-2">{c.description ?? 'Core curriculum batch.'}</p>

                  <div className="pt-2 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="cos-text-muted">Instructor</span>
                      <span className="font-semibold">{c.faculty?.full_name ?? 'TBA'}</span>
                    </div>
                    {c.room && (
                      <div className="flex justify-between">
                        <span className="cos-text-muted">Room</span>
                        <span className="font-mono-code">{c.room}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-5 py-3 border-t cos-border cos-surface-muted flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3">
                    <Link
                      to={`${basePrefix}/timetable`}
                      className="inline-flex items-center gap-1 font-medium cos-text-muted hover:cos-text"
                    >
                      <CalendarClock className="h-3.5 w-3.5" /> Timetable
                    </Link>
                    <Link
                      to={`${basePrefix}/attendance`}
                      className="inline-flex items-center gap-1 font-semibold cos-primary-text hover:underline"
                    >
                      Attendance <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  {role === 'college_admin' && (
                    <button
                      onClick={() => {
                        setEnrollCourse(c);
                        setStudentSearch('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg cos-primary-bg font-semibold cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Enroll
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div key={c.id} className="cos-card p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-code text-xs font-bold px-2 py-0.5 rounded cos-surface-muted cos-primary-text">
                      {c.code}
                    </span>
                    <span className="text-xs cos-text-muted">{c.credits} Credits</span>
                  </div>
                  <h3 className="font-display font-bold text-base">{c.title}</h3>
                  <p className="text-xs cos-text-muted line-clamp-2">{c.description ?? 'Core curriculum course.'}</p>
                </div>

                <div className="pt-3 border-t cos-border space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="cos-text-muted">Branch</span>
                    <span className="font-medium">{c.branch}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="cos-text-muted">Instructor</span>
                    <span className="font-medium">{c.faculty?.full_name ?? 'TBA'}</span>
                  </div>
                  {c.room && (
                    <div className="flex justify-between">
                      <span className="cos-text-muted">Room</span>
                      <span className="font-mono-code">{c.room}</span>
                    </div>
                  )}

                  {role === 'college_admin' && (
                    <button
                      onClick={() => {
                        setEnrollCourse(c);
                        setStudentSearch('');
                        setFoundStudents([]);
                        setEnrolledStudentIds([]);
                        setEnrollErr(null);
                      }}
                      className="w-full mt-2 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border cos-border cos-surface-muted hover:opacity-90 font-semibold cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5 cos-secondary-text" /> Enroll Student
                    </button>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* Enroll Modal */}
      <ModalDialog
        open={Boolean(enrollCourse)}
        title={
          enrollCourse ? (
            <>
              <Users className="h-4 w-4 cos-primary-text" /> Enroll in {enrollCourse.code}
            </>
          ) : null
        }
        closeLabel="Close enrollment modal"
        maxWidthClass="max-w-md"
        onClose={() => {
          setEnrollCourse(null);
          setEnrollErr(null);
          setEnrolledStudentIds([]);
        }}
      >
            {enrollErr && (
              <div role="alert" className="p-3 rounded border cos-alert-danger text-xs">
                {enrollErr}
              </div>
            )}
            <div className="space-y-1">
              <label htmlFor="course-enroll-search" className="block text-xs font-medium cos-text">
                Find Student <span className="cos-danger-text">*</span>
              </label>
              <input
                id="course-enroll-search"
                autoFocus
                placeholder="e.g. Aarav Sharma or 2026CSE001"
                value={studentSearch}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                  if (enrollErr) setEnrollErr(null);
                }}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {studentSearch.trim().length >= 2 && foundStudents.length === 0 && (
                <div className="text-xs cos-text-muted py-2">No matching students found.</div>
              )}
              {foundStudents.map((s) => {
                const alreadyEnrolled = enrolledStudentIds.includes(s.id);
                const isBusy = enrollingStudentId === s.id;
                return (
                  <div key={s.id} className="flex items-center justify-between p-2.5 rounded-xl cos-surface-muted border cos-border text-xs">
                    <div>
                      <div className="font-semibold">{s.full_name}</div>
                      <div className="cos-text-muted font-mono-code">{s.roll_number}</div>
                    </div>
                    {alreadyEnrolled ? (
                      <span className="px-2.5 py-1 rounded cos-badge-success font-semibold">
                        Enrolled
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(enrollingStudentId)}
                        onClick={() => enrollStudent(s.id)}
                        className="px-3 py-1 rounded cos-primary-bg font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isBusy ? 'Enrolling…' : 'Enroll'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
      </ModalDialog>

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};
