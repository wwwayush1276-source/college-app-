import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FolderOpen,
  GraduationCap,
  KeyRound,
  MapPin,
  Megaphone,
  Palette,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCollegeTheme } from '../context/CollegeThemeContext';
import { supabase } from '../lib/supabase';
import { DigitalQrIdCard } from '../components/DigitalQrIdCard';
import { AdminAnalyticsPanel } from '../components/portals/AdminAnalyticsPanel';
import { FacultyWorkspacePanel } from '../components/portals/FacultyWorkspacePanel';
import { Target75Calculator } from '../components/portals/Target75Calculator';
import { AttendanceEarlyWarningCard } from '../components/portals/AttendanceEarlyWarningCard';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { ModalDialog } from '../components/ModalDialog';
import type { CourseRecord, NoticeEvent, StudentRecord } from '../types/domain';

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export const DashboardOverview: React.FC = () => {
  const { college: tenant } = useCollegeTheme();
  const { profile, role, user } = useAuth();
  const location = useLocation();

  const [metrics, setMetrics] = useState({
    studentsCount: 0,
    coursesCount: 0,
    contentsCount: 0,
    studentGpa: null as number | null,
    pendingFeesCents: 0,
    attendanceRate: null as number | null,
  });
  const [recentNotices, setRecentNotices] = useState<NoticeEvent[]>([]);
  const [batchCourses, setBatchCourses] = useState<CourseRecord[]>([]);
  const [studentProfile, setStudentProfile] = useState<StudentRecord | null>(null);
  const [branchOnlyNotices, setBranchOnlyNotices] = useState(true);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!tenant || !role || !user) return;

    let studentsCount = 0;
    let studentGpa: number | null = null;
    let pendingFeesCents = 0;
    let attendanceRate: number | null = null;
    let studentRow: StudentRecord | null = null;

    if (role === 'college_admin' || role === 'faculty') {
      const { count } = await supabase.from('students').select('id', { count: 'exact', head: true });
      studentsCount = count ?? 0;
    }

    if (role === 'student') {
      const [{ data: stu }, { data: fees }, { data: att }] = await Promise.all([
        supabase
          .from('students')
          .select(
            'id, college_id, user_id, roll_number, full_name, email, branch, semester, enrollment_year, cgpa, attendance_pct, fee_status, status, created_at'
          )
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase.from('fee_invoices').select('amount_cents, paid_cents, status').neq('status', 'paid').range(0, 49),
        supabase.from('attendance_logs').select('status').neq('status', 'excused').range(0, 199),
      ]);
      studentRow = (stu as StudentRecord | null) ?? null;
      setStudentProfile(studentRow);
      studentGpa = studentRow?.cgpa ?? null;
      pendingFeesCents = (fees ?? []).reduce(
        (sum, f) => sum + Math.max(0, Number(f.amount_cents) - Number(f.paid_cents)),
        0
      );
      if (studentRow && typeof studentRow.attendance_pct === 'number') {
        attendanceRate = Number(studentRow.attendance_pct);
      } else if (att && att.length > 0) {
        const present = att.filter((a) => a.status === 'present' || a.status === 'late').length;
        attendanceRate = Math.round((present / att.length) * 100);
      }
    }

    let noticesQuery = supabase
      .from('notices')
      .select('*')
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .range(0, 3);

    if (role === 'student' && branchOnlyNotices && studentRow?.branch) {
      const safeBranch = studentRow.branch.replace(/[,()]/g, '').trim();
      if (safeBranch) {
        noticesQuery = noticesQuery.or(
          `category.ilike.%${safeBranch}%,category.in.("General","Academics","Examinations","Campus Event")`
        );
      }
    }

    const [{ count: coursesCount }, { data: notices }, { count: contentsCount }, coursesRes] = await Promise.all([
      supabase.from('courses').select('id', { count: 'exact', head: true }),
      noticesQuery,
      supabase.from('campus_contents').select('id', { count: 'exact', head: true }),
      role === 'student' && studentRow
        ? supabase
            .from('enrollments')
            .select('courses(*, faculty:profiles!courses_faculty_id_fkey(full_name, email))')
            .eq('student_id', studentRow.id)
            .range(0, 5)
        : role === 'faculty'
        ? supabase
            .from('courses')
            .select('*, faculty:profiles!courses_faculty_id_fkey(full_name, email)')
            .eq('faculty_id', user.id)
            .order('code')
            .range(0, 5)
        : supabase
            .from('courses')
            .select('*, faculty:profiles!courses_faculty_id_fkey(full_name, email)')
            .order('code')
            .range(0, 5),
    ]);

    let resolvedBatches: CourseRecord[] = [];
    if (role === 'student' && studentRow) {
      resolvedBatches = ((coursesRes.data ?? []) as Array<{ courses?: CourseRecord | null }>)
        .map((row) => row.courses)
        .filter((c): c is CourseRecord => Boolean(c));
      if (resolvedBatches.length === 0) {
        const { data: fallbackCourses } = await supabase
          .from('courses')
          .select('*, faculty:profiles!courses_faculty_id_fkey(full_name, email)')
          .order('code')
          .range(0, 5);
        resolvedBatches = (fallbackCourses as CourseRecord[]) ?? [];
      }
    } else {
      resolvedBatches = (coursesRes.data as CourseRecord[]) ?? [];
    }

    setMetrics({
      studentsCount,
      coursesCount: coursesCount ?? 0,
      contentsCount: contentsCount ?? 0,
      studentGpa,
      pendingFeesCents,
      attendanceRate,
    });
    setRecentNotices((notices as NoticeEvent[]) ?? []);
    setBatchCourses(resolvedBatches);
  }, [tenant, role, user, branchOnlyNotices]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (!tenant || !role) return null;

  const basePrefix = location.pathname.startsWith('/c/') ? `/c/${tenant.slug}` : `/${tenant.slug}`;
  const mapPath = role === 'college_admin' ? 'admin/map' : role === 'student' ? 'student/map' : 'campus-map';

  const visibleNotices = recentNotices;
  const isPwHub = tenant.layout_preset === 'edtech_pw';

  return (
    <div className="space-y-6">
      {isPwHub ? (
        <>
          {/* PW-Style Greeting Hero Banner */}
          <div
            className="rounded-2xl p-6 sm:p-7 cos-on-primary shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-5"
            style={{
              background: `linear-gradient(135deg, ${tenant.palette.primary}, ${tenant.palette.secondary})`,
            }}
          >
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full cos-header-pill">
                <Sparkles className="h-3.5 w-3.5" />
                {tenant.short_name} Study Hub • {role.replace('_', ' ')}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight">
                {getGreeting()}, {profile?.full_name ?? 'Learner'}!
              </h1>
              <p className="text-xs sm:text-sm opacity-90">
                {role === 'student' && studentProfile
                  ? `${studentProfile.branch} • Semester ${studentProfile.semester} • Stay consistent to hit your 75%+ target.`
                  : `${tenant.name} — Organized batches, live attendance & campus alerts in one study workspace.`}
              </p>

              <div className="flex flex-wrap gap-2 pt-2">
                <Link
                  to={`${basePrefix}/courses`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl cos-surface cos-text text-xs font-bold shadow-sm hover:opacity-95"
                >
                  <BookOpen className="h-3.5 w-3.5 cos-primary-text" /> Explore Batches
                </Link>
                <button
                  type="button"
                  onClick={() => setShowChangePasswordModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl cos-header-pill text-xs font-semibold cursor-pointer hover:opacity-90"
                >
                  <KeyRound className="h-3.5 w-3.5" /> Change Password
                </button>
              </div>
            </div>

            {/* Progress / Attendance Summary Pill */}
            <div className="grid grid-cols-3 gap-2.5 shrink-0">
              {role === 'student' ? (
                <>
                  <div className="rounded-xl p-3 cos-header-pill text-center min-w-[84px]">
                    <div className="text-[10px] uppercase tracking-wide opacity-85">Attendance</div>
                    <div className="font-display text-xl font-extrabold mt-0.5">
                      {metrics.attendanceRate !== null ? `${metrics.attendanceRate}%` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl p-3 cos-header-pill text-center min-w-[84px]">
                    <div className="text-[10px] uppercase tracking-wide opacity-85">CGPA</div>
                    <div className="font-display text-xl font-extrabold mt-0.5">
                      {metrics.studentGpa !== null ? Number(metrics.studentGpa).toFixed(2) : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl p-3 cos-header-pill text-center min-w-[84px]">
                    <div className="text-[10px] uppercase tracking-wide opacity-85">Fee Due</div>
                    <div className="font-display text-xl font-extrabold mt-0.5">
                      ${(metrics.pendingFeesCents / 100).toFixed(0)}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-xl p-3 cos-header-pill text-center min-w-[84px]">
                    <div className="text-[10px] uppercase tracking-wide opacity-85">Students</div>
                    <div className="font-display text-xl font-extrabold mt-0.5">
                      {metrics.studentsCount.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl p-3 cos-header-pill text-center min-w-[84px]">
                    <div className="text-[10px] uppercase tracking-wide opacity-85">Batches</div>
                    <div className="font-display text-xl font-extrabold mt-0.5">{metrics.coursesCount}</div>
                  </div>
                  <div className="rounded-xl p-3 cos-header-pill text-center min-w-[84px]">
                    <div className="text-[10px] uppercase tracking-wide opacity-85">Resources</div>
                    <div className="font-display text-xl font-extrabold mt-0.5">{metrics.contentsCount}</div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Quick-Action Icon Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { to: 'courses', label: 'My Batches', sub: `${metrics.coursesCount} active`, icon: BookOpen },
              { to: 'attendance', label: 'Attendance', sub: 'Daily tracker', icon: CheckCircle2 },
              { to: 'timetable', label: 'Timetable', sub: 'Class slots', icon: CalendarClock },
              { to: 'campus-content', label: 'Study Vault', sub: `${metrics.contentsCount} files`, icon: FolderOpen },
              { to: 'notices-events', label: 'Updates', sub: 'Notices & events', icon: Megaphone },
              { to: mapPath, label: 'Campus Map', sub: 'Locations', icon: MapPin },
            ].map((tile) => {
              const Icon = tile.icon;
              return (
                <Link
                  key={tile.to}
                  to={`${basePrefix}/${tile.to}`}
                  className="cos-card p-3.5 flex items-center gap-3 hover:-translate-y-0.5 transition"
                >
                  <div className="h-10 w-10 rounded-xl cos-surface-muted flex items-center justify-center shrink-0">
                    <Icon className="h-5 w-5 cos-primary-text" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-xs truncate">{tile.label}</div>
                    <div className="text-[11px] cos-text-muted truncate">{tile.sub}</div>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* PW Batch-Style Course Cards */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-lg flex items-center gap-2">
                  <GraduationCap className="h-5 w-5 cos-primary-text" />
                  {role === 'student' ? 'Your Learning Batches' : 'Active Course Batches'}
                </h2>
                <p className="text-xs cos-text-muted">Quick access to batch instructors, credits, and schedules</p>
              </div>
              <Link
                to={`${basePrefix}/courses`}
                className="inline-flex items-center gap-1 text-xs font-semibold cos-primary-text hover:underline"
              >
                All Batches <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {batchCourses.length === 0 ? (
              <div className="cos-card p-6 text-xs cos-text-muted">
                No courses published for your portal yet.
              </div>
            ) : (
              <div className="flex overflow-x-auto snap-x gap-4 pb-2 md:grid md:grid-cols-2 lg:grid-cols-3 md:overflow-visible md:pb-0">
                {batchCourses.map((c) => (
                  <div
                    key={c.id}
                    className="cos-card overflow-hidden flex flex-col justify-between min-w-[265px] sm:min-w-[290px] md:min-w-0 snap-start"
                  >
                    <div
                      className="p-4 cos-on-primary flex items-center justify-between gap-2"
                      style={{
                        background: `linear-gradient(135deg, ${tenant.palette.primary}, ${tenant.palette.accent})`,
                      }}
                    >
                      <span className="font-mono-code text-xs font-bold px-2.5 py-0.5 rounded-full cos-header-pill">
                        {c.code}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full cos-header-pill">
                        Sem {c.semester} • {c.credits} Cr
                      </span>
                    </div>

                    <div className="p-4 space-y-2 flex-1">
                      <div className="text-[11px] font-semibold uppercase tracking-wider cos-primary-text">
                        {c.branch}
                      </div>
                      <h3 className="font-display font-bold text-sm leading-snug line-clamp-2">{c.title}</h3>
                      <div className="text-xs cos-text-muted pt-1">
                        Faculty: <span className="font-semibold cos-text">{c.faculty?.full_name ?? 'TBA'}</span>
                      </div>
                      {c.room && (
                        <div className="text-[11px] cos-text-muted font-mono-code">Room: {c.room}</div>
                      )}
                    </div>

                    <div className="px-4 py-3 border-t cos-border cos-surface-muted flex items-center justify-between gap-2 text-xs">
                      <Link
                        to={`${basePrefix}/timetable`}
                        className="font-medium cos-text-muted hover:cos-text"
                      >
                        Schedule
                      </Link>
                      <Link
                        to={`${basePrefix}/courses`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg cos-primary-bg font-semibold"
                      >
                        Open Batch <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          {/* Welcome Banner */}
          <div className="cos-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider cos-primary-text">
            {tenant.name} • {role.replace('_', ' ')}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">
            Welcome back, {profile?.full_name ?? 'Member'}
          </h1>
          <p className="text-sm cos-text-muted">
            Active UI Preset: <span className="font-semibold">{tenant.layout_preset.replace('_', ' ')}</span> • Strict tenant isolation enforced at Postgres RLS.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {role === 'college_admin' && (
            <Link
              to={`${basePrefix}/brand-studio`}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl cos-primary-bg text-xs font-semibold"
            >
              <Palette className="h-4 w-4" /> Customize Brand & UI
            </Link>
          )}
          <Link
            to={`${basePrefix}/${mapPath}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border cos-border cos-surface-muted text-xs font-semibold"
          >
            <MapPin className="h-4 w-4 cos-secondary-text" /> Open Campus Map
          </Link>
          <button
            type="button"
            onClick={() => setShowChangePasswordModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border cos-border cos-surface-muted text-xs font-semibold cursor-pointer hover:opacity-90"
          >
            <KeyRound className="h-4 w-4 cos-primary-text" /> Change Password
          </button>
        </div>
      </div>
        </>
      )}

      {/* Role-Specific KPI Row */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {role !== 'student' ? (
          <Link
            to={`${basePrefix}/${role === 'college_admin' ? 'admin/students' : 'students'}`}
            className="cos-card p-5 hover:opacity-95 transition"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs cos-text-muted">
                {role === 'faculty' ? 'My Course Students' : 'Enrolled Students'}
              </span>
              <Users className="h-4 w-4 cos-primary-text" />
            </div>
            <div className="font-display text-3xl font-bold mt-2">
              {metrics.studentsCount.toLocaleString()}
            </div>
            <div className="text-[11px] cos-text-muted mt-1">Indexed pg_trgm search active</div>
          </Link>
        ) : (
          <Link to={`${basePrefix}/grades`} className="cos-card p-5 hover:opacity-95 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs cos-text-muted">Cumulative CGPA</span>
              <Award className="h-4 w-4 cos-primary-text" />
            </div>
            <div className="font-display text-3xl font-bold mt-2">
              {metrics.studentGpa !== null ? metrics.studentGpa.toFixed(2) : '—'}
            </div>
            <div className="text-[11px] cos-text-muted mt-1">
              {studentProfile ? `${studentProfile.branch} • Sem ${studentProfile.semester}` : 'Out of 4.00 scale'}
            </div>
          </Link>
        )}

        <Link to={`${basePrefix}/courses`} className="cos-card p-5 hover:opacity-95 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs cos-text-muted">Active Courses</span>
            <BookOpen className="h-4 w-4 cos-secondary-text" />
          </div>
          <div className="font-display text-3xl font-bold mt-2">{metrics.coursesCount}</div>
          <div className="text-[11px] cos-text-muted mt-1">View syllabus & rosters</div>
        </Link>

        {role === 'student' ? (
          <Link to={`${basePrefix}/attendance`} className="cos-card p-5 hover:opacity-95 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs cos-text-muted">Attendance %</span>
              <CheckCircle2 className="h-4 w-4 cos-secondary-text" />
            </div>
            <div className="font-display text-3xl font-bold mt-2">
              {metrics.attendanceRate !== null ? `${metrics.attendanceRate.toFixed(1)}%` : '—'}
            </div>
            <div className="text-[11px] cos-text-muted mt-1">Open 75% Target Calculator →</div>
          </Link>
        ) : (
          <Link to={`${basePrefix}/campus-content`} className="cos-card p-5 hover:opacity-95 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs cos-text-muted">Campus Resources</span>
              <FolderOpen className="h-4 w-4 cos-accent-text" />
            </div>
            <div className="font-display text-3xl font-bold mt-2">{metrics.contentsCount}</div>
            <div className="text-[11px] cos-text-muted mt-1">Tenant-isolated storage</div>
          </Link>
        )}

        {role === 'student' ? (
          <Link to={`${basePrefix}/fees`} className="cos-card p-5 hover:opacity-95 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs cos-text-muted">Fee Status</span>
              <CreditCard className="h-4 w-4 cos-accent-text" />
            </div>
            <div className="flex items-center gap-2 mt-2">
              <span className="font-display text-2xl font-bold">
                ${(metrics.pendingFeesCents / 100).toLocaleString()}
              </span>
              {studentProfile && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                    studentProfile.fee_status === 'paid'
                      ? 'cos-badge-success'
                      : studentProfile.fee_status === 'overdue'
                      ? 'cos-badge-danger'
                      : 'cos-badge-warning'
                  }`}
                >
                  {studentProfile.fee_status}
                </span>
              )}
            </div>
            <div className="text-[11px] cos-text-muted mt-1">View invoices & receipts</div>
          </Link>
        ) : (
          <Link to={`${basePrefix}/timetable`} className="cos-card p-5 hover:opacity-95 transition">
            <div className="flex items-center justify-between">
              <span className="text-xs cos-text-muted">Security Status</span>
              <ShieldCheck className="h-4 w-4 cos-secondary-text" />
            </div>
            <div className="font-display text-xl font-bold mt-2">RLS Enforced</div>
            <div className="text-[11px] cos-text-muted mt-1">Zero cross-tenant leakage</div>
          </Link>
        )}
      </div>

      {/* Role-Specific Deep Modules */}
      {role === 'college_admin' && <AdminAnalyticsPanel tenant={tenant} basePrefix={basePrefix} />}

      {role === 'faculty' && <FacultyWorkspacePanel tenant={tenant} onNoticePublished={loadDashboard} />}

      {/* Notices + Student QR ID & Target Calculator / Quick Actions */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 cos-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-lg flex items-center gap-2">
              <Megaphone className="h-5 w-5 cos-primary-text" />
              {role === 'student' ? 'Branch & Campus Notices' : 'Latest Notices & Events'}
            </h2>
            <div className="flex items-center gap-2">
              {role === 'student' && studentProfile && (
                <div className="inline-flex rounded-xl border cos-border cos-surface-muted p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBranchOnlyNotices(true)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      branchOnlyNotices ? 'cos-primary-bg' : 'cos-text-muted'
                    }`}
                  >
                    {studentProfile.branch}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBranchOnlyNotices(false)}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      !branchOnlyNotices ? 'cos-primary-bg' : 'cos-text-muted'
                    }`}
                  >
                    All
                  </button>
                </div>
              )}
              <Link to={`${basePrefix}/notices-events`} className="text-xs font-semibold cos-primary-text">
                View All →
              </Link>
            </div>
          </div>

          <div className="space-y-3">
            {visibleNotices.length === 0 ? (
              <p className="text-sm cos-text-muted">No notices posted for this filter yet.</p>
            ) : (
              visibleNotices.slice(0, 4).map((n) => (
                <div key={n.id} className="p-4 rounded-xl cos-surface-muted border cos-border space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider cos-primary-text">
                      {n.kind.replace('_', ' ')} • {n.category}
                    </span>
                    {n.is_pinned && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full cos-secondary-bg font-semibold">
                        Pinned
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-sm">{n.title}</div>
                  <p className="text-xs cos-text-muted line-clamp-2">{n.body}</p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          {role === 'student' && studentProfile && (
            <>
              <DigitalQrIdCard tenant={tenant} student={studentProfile} />
              <AttendanceEarlyWarningCard />
              <Target75Calculator initialPct={studentProfile.attendance_pct} />
            </>
          )}

          <div className="cos-card p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Campus Quick Actions</h2>
            <div className="grid grid-cols-2 gap-3">
              <Link
                to={`${basePrefix}/timetable`}
                className="p-4 rounded-xl cos-surface-muted border cos-border hover:opacity-90 space-y-1.5"
              >
                <CalendarClock className="h-5 w-5 cos-primary-text" />
                <div className="font-semibold text-xs">Class Timetable</div>
              </Link>
              <Link
                to={`${basePrefix}/campus-content`}
                className="p-4 rounded-xl cos-surface-muted border cos-border hover:opacity-90 space-y-1.5"
              >
                <FolderOpen className="h-5 w-5 cos-secondary-text" />
                <div className="font-semibold text-xs">Campus Content</div>
              </Link>
              <Link
                to={`${basePrefix}/${mapPath}`}
                className="p-4 rounded-xl cos-surface-muted border cos-border hover:opacity-90 space-y-1.5"
              >
                <MapPin className="h-5 w-5 cos-accent-text" />
                <div className="font-semibold text-xs">Interactive Map</div>
              </Link>
              <Link
                to={`${basePrefix}/notices-events`}
                className="p-4 rounded-xl cos-surface-muted border cos-border hover:opacity-90 space-y-1.5"
              >
                <Megaphone className="h-5 w-5 cos-primary-text" />
                <div className="font-semibold text-xs">Events & Contacts</div>
              </Link>
            </div>
          </div>
        </div>
      </div>

      <ModalDialog
        open={showChangePasswordModal}
        title="Change Password"
        closeLabel="Close change password modal"
        onClose={() => setShowChangePasswordModal(false)}
      >
        <ChangePasswordCard embedded />
      </ModalDialog>
    </div>
  );
};
