import React, { useCallback, useEffect, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, FileText, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTenant } from '../contexts/TenantContext';
import { GradeFormSchema, scoreToGrade } from '../lib/schemas';
import { supabase } from '../lib/supabase';
import type { CourseRecord } from '../types/domain';

interface GradeRow {
  id: string;
  assessment_title: string;
  score: number;
  max_score: number;
  letter_grade: string;
  grade_points: number;
  graded_at: string;
  courses?: { code: string; title: string; credits: number } | null;
  students?: { roll_number: string; full_name: string } | null;
}

const PAGE_SIZE = 25;

export const GradesPage: React.FC = () => {
  const { tenant } = useTenant();
  const { role, user, logAuditEvent } = useAuth();

  const [grades, setGrades] = useState<GradeRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [overallGpa, setOverallGpa] = useState<string>('—');
  const [courses, setCourses] = useState<CourseRecord[]>([]);
  const [enrolledStudents, setEnrolledStudents] = useState<Array<{ id: string; full_name: string; roll_number: string }>>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [assessmentTitle, setAssessmentTitle] = useState('Final Course Grade');
  const [score, setScore] = useState(90);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadGrades = useCallback(async () => {
    if (!tenant || !user) return;
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data: gData, count, error } = await supabase
      .from('grades')
      .select('*, courses(code, title, credits), students(roll_number, full_name)', { count: 'exact' })
      .order('graded_at', { ascending: false })
      .range(from, to);

    if (error) {
      setErrMsg(error.message);
      return;
    }

    const pageRows = (gData as unknown as GradeRow[]) ?? [];
    setGrades(pageRows);
    setTotalCount(count ?? 0);

    if (role === 'student') {
      const { data: gpaRows } = await supabase
        .from('grades')
        .select('grade_points, courses(credits)')
        .range(0, 199);
      const valid = (gpaRows ?? []) as unknown as Array<{ grade_points: number; courses?: { credits?: number } | null }>;
      if (valid.length === 0) {
        setOverallGpa('—');
      } else {
        let weighted = 0;
        let totalCredits = 0;
        for (const r of valid) {
          const credits = Number(r.courses?.credits ?? 1);
          weighted += Number(r.grade_points) * credits;
          totalCredits += credits;
        }
        setOverallGpa(totalCredits > 0 ? (weighted / totalCredits).toFixed(2) : '—');
      }
    } else if (pageRows.length > 0) {
      setOverallGpa(
        (pageRows.reduce((acc, g) => acc + Number(g.grade_points), 0) / pageRows.length).toFixed(2)
      );
    } else {
      setOverallGpa('—');
    }
  }, [tenant, role, user, page]);

  useEffect(() => {
    loadGrades();
  }, [loadGrades]);

  useEffect(() => {
    if (!tenant || !user || role === 'student') return;
    let q = supabase.from('courses').select('*').order('code').range(0, 99);
    if (role === 'faculty') q = q.eq('faculty_id', user.id);
    q.then(({ data: cData }) => {
      const list = (cData as CourseRecord[]) ?? [];
      setCourses(list);
      setSelectedCourseId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? ''));
    });
  }, [tenant, role, user]);

  useEffect(() => {
    if (role === 'student' || !selectedCourseId) return;
    supabase
      .from('enrollments')
      .select('student_id, students(id, full_name, roll_number)')
      .eq('course_id', selectedCourseId)
      .range(0, 99)
      .then(({ data }) => {
        const list = (data ?? [])
          .map((d: Record<string, unknown>) => d.students as { id: string; full_name: string; roll_number: string } | null)
          .filter(Boolean) as Array<{ id: string; full_name: string; roll_number: string }>;
        setEnrolledStudents(list);
        setStudentId(list[0]?.id ?? '');
      });
  }, [role, selectedCourseId]);

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant || !user) return;
    setErrMsg(null);
    const parsed = GradeFormSchema.safeParse({
      course_id: selectedCourseId,
      student_id: studentId,
      assessment_title: assessmentTitle,
      score,
      max_score: 100,
    });
    if (!parsed.success) {
      setErrMsg(parsed.error.issues.map((i) => i.message).join('; '));
      return;
    }

    const { letter, points } = scoreToGrade(parsed.data.score);

    const { error } = await supabase.from('grades').upsert(
      {
        college_id: tenant.id,
        course_id: parsed.data.course_id,
        student_id: parsed.data.student_id,
        assessment_title: parsed.data.assessment_title,
        score: parsed.data.score,
        max_score: 100,
        letter_grade: letter,
        grade_points: points,
        graded_by: user.id,
        graded_at: new Date().toISOString(),
      },
      { onConflict: 'college_id,course_id,student_id,assessment_title' }
    );

    if (error) {
      setErrMsg(error.message);
      return;
    }

    await logAuditEvent({
      action: 'GRADE_RECORDED',
      targetType: 'grade',
      targetId: parsed.data.student_id,
      metadata: { course_id: parsed.data.course_id, letter_grade: letter, score: parsed.data.score },
      tenantId: tenant.id,
    });
    loadGrades();
  };

  const gpa = overallGpa;

  return (
    <div className="space-y-6">
      <div className="cos-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <FileText className="h-6 w-6 cos-primary-text" />
            {role === 'student' ? 'Official Transcript & GPA' : 'Grades & Assessment Ledger'}
          </h1>
          <p className="text-xs cos-text-muted mt-1">
            {role === 'student'
              ? 'Strictly isolated to your own academic assessments.'
              : 'Faculty can only grade students enrolled in their assigned courses.'}
          </p>
        </div>

        <div className="flex items-center gap-2 px-4 py-2 rounded-xl cos-surface-muted border cos-border">
          <Award className="h-5 w-5 cos-secondary-text" />
          <div>
            <div className="text-[11px] cos-text-muted">{role === 'student' ? 'Term GPA' : 'Recorded Avg GPA'}</div>
            <div className="font-display font-bold text-lg">{gpa}</div>
          </div>
        </div>
      </div>

      {role !== 'student' && (
        <form onSubmit={handleSaveGrade} className="cos-card p-5 space-y-4">
          <div className="font-display font-bold text-sm flex items-center gap-2">
            <Plus className="h-4 w-4 cos-primary-text" /> Record / Update Grade
          </div>
          {errMsg && <div role="alert" className="text-xs cos-danger-text">{errMsg}</div>}
          <div className="grid sm:grid-cols-5 gap-3 items-end">
            <div className="space-y-1">
              <label htmlFor="grade-course" className="block text-xs font-medium cos-text">
                Course <span className="cos-danger-text">*</span>
              </label>
              <select
                id="grade-course"
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="grade-student" className="block text-xs font-medium cos-text">
                Student <span className="cos-danger-text">*</span>
              </label>
              <select
                id="grade-student"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              >
                {enrolledStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.roll_number})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="grade-assessment" className="block text-xs font-medium cos-text">
                Assessment Title <span className="cos-danger-text">*</span>
              </label>
              <input
                id="grade-assessment"
                required
                placeholder="e.g. Mid-Semester Exam"
                value={assessmentTitle}
                onChange={(e) => setAssessmentTitle(e.target.value)}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="grade-score" className="block text-xs font-medium cos-text">
                Score (0–100) <span className="cos-danger-text">*</span>
              </label>
              <input
                id="grade-score"
                type="number"
                min={0}
                max={100}
                step="0.5"
                required
                placeholder="e.g. 88"
                value={score}
                onChange={(e) => setScore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded border cos-border cos-surface-muted text-sm cos-tabular"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded cos-primary-bg text-xs font-semibold cursor-pointer">
              Save ({scoreToGrade(score).letter})
            </button>
          </div>
        </form>
      )}

      <div className="cos-card overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="cos-surface-muted border-b cos-border text-xs uppercase cos-text-muted">
            <tr>
              <th className="px-4 py-3">Course</th>
              {role !== 'student' && <th className="px-4 py-3">Student</th>}
              <th className="px-4 py-3">Assessment</th>
              <th className="px-4 py-3">Score</th>
              <th className="px-4 py-3">Grade</th>
              <th className="px-4 py-3">Points</th>
            </tr>
          </thead>
          <tbody className="divide-y cos-border">
            {grades.map((g) => (
              <tr key={g.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{g.courses?.code}</div>
                  <div className="text-xs cos-text-muted">{g.courses?.title}</div>
                </td>
                {role !== 'student' && (
                  <td className="px-4 py-3">
                    <div className="font-medium">{g.students?.full_name}</div>
                    <div className="text-xs font-mono-code cos-text-muted">{g.students?.roll_number}</div>
                  </td>
                )}
                <td className="px-4 py-3 text-xs">{g.assessment_title}</td>
                <td className="px-4 py-3 font-mono-code text-xs">
                  {Number(g.score).toFixed(1)} / {Number(g.max_score)}
                </td>
                <td className="px-4 py-3">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold cos-surface-muted cos-primary-text">
                    {g.letter_grade}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono-code font-semibold">{Number(g.grade_points).toFixed(2)}</td>
              </tr>
            ))}
            {grades.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center cos-text-muted text-xs">
                  No graded assessments yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
        <div className="px-4 py-3 border-t cos-border flex items-center justify-between text-xs">
          <span className="cos-text-muted">
            Page <strong>{page}</strong> of <strong>{Math.max(1, Math.ceil(totalCount / PAGE_SIZE))}</strong> ({totalCount.toLocaleString()} records)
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
};
