-- 0004_rls_policies.sql
-- Non-recursive SECURITY DEFINER scoping helpers, Row-Level Security policies
-- with InitPlan (SELECT ...) caching, and table-level privileges.

-- Non-recursive scoping helpers (break circular RLS between students <-> enrollments <-> courses)
CREATE OR REPLACE FUNCTION public.is_student_enrolled_for_faculty(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.enrollments e
    JOIN public.courses c ON c.id = e.course_id
    WHERE e.student_id = p_student_id
      AND e.college_id = (SELECT public.current_college_id())
      AND c.college_id = (SELECT public.current_college_id())
      AND c.faculty_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_own_student_record(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.college_id = (SELECT public.current_college_id())
      AND s.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_faculty_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    WHERE c.id = p_course_id
      AND c.college_id = (SELECT public.current_college_id())
      AND c.faculty_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_faculty_enrolled_pair(p_course_id UUID, p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.courses c
    JOIN public.enrollments e ON e.course_id = c.id
    WHERE c.id = p_course_id
      AND c.college_id = (SELECT public.current_college_id())
      AND c.faculty_id = (SELECT auth.uid())
      AND e.student_id = p_student_id
      AND e.college_id = (SELECT public.current_college_id())
  );
$$;

-- Enable RLS on every public table
ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.important_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_map_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.college_requests ENABLE ROW LEVEL SECURITY;

-- 1. COLLEGES
CREATE POLICY colleges_select_scoped
  ON public.colleges FOR SELECT TO authenticated
  USING (
    (SELECT public.is_super_admin())
    OR (id = (SELECT public.current_college_id()) AND status = 'active')
  );

CREATE POLICY colleges_super_admin_insert
  ON public.colleges FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_super_admin()));

CREATE POLICY colleges_super_admin_update
  ON public.colleges FOR UPDATE TO authenticated
  USING ((SELECT public.is_super_admin()))
  WITH CHECK ((SELECT public.is_super_admin()));

CREATE POLICY colleges_admin_update_theme
  ON public.colleges FOR UPDATE TO authenticated
  USING (id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY colleges_super_admin_delete
  ON public.colleges FOR DELETE TO authenticated
  USING ((SELECT public.is_super_admin()));

-- 2. PROFILES
CREATE POLICY profiles_select_scoped
  ON public.profiles FOR SELECT TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
    OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_active_college()) AND role = 'faculty')
    OR ((SELECT public.is_super_admin()) AND role IN ('college_admin', 'super_admin'))
  );

CREATE POLICY profiles_insert_admin_only
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (
    (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()) AND role IN ('student', 'faculty'))
    OR ((SELECT public.is_super_admin()) AND role IN ('college_admin', 'super_admin'))
  );

CREATE POLICY profiles_update_self_safe
  ON public.profiles FOR UPDATE TO authenticated
  USING (
    id = (SELECT auth.uid())
    OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  )
  WITH CHECK (
    id = (SELECT auth.uid())
    OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  );

CREATE POLICY profiles_delete_admin_only
  ON public.profiles FOR DELETE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_college_admin())
    AND id <> (SELECT auth.uid())
  );

-- 3. STUDENTS (Super Admin BLOCKED from PII; Student self-only; Faculty course-scoped)
CREATE POLICY students_admin_select
  ON public.students FOR SELECT TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY students_student_select_own
  ON public.students FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_student())
    AND user_id = (SELECT auth.uid())
  );

CREATE POLICY students_faculty_select_enrolled
  ON public.students FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_faculty())
    AND (SELECT public.is_student_enrolled_for_faculty(students.id))
  );

CREATE POLICY students_admin_insert
  ON public.students FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY students_admin_update
  ON public.students FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY students_admin_delete
  ON public.students FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 4. COURSES
CREATE POLICY courses_college_select
  ON public.courses FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
  );

CREATE POLICY courses_admin_insert
  ON public.courses FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY courses_admin_update
  ON public.courses FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY courses_admin_delete
  ON public.courses FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 5. ENROLLMENTS
CREATE POLICY enrollments_select_scoped
  ON public.enrollments FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(enrollments.course_id)))
      OR ((SELECT public.is_student()) AND (SELECT public.is_own_student_record(enrollments.student_id)))
    )
  );

CREATE POLICY enrollments_admin_insert
  ON public.enrollments FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY enrollments_admin_update
  ON public.enrollments FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY enrollments_admin_delete
  ON public.enrollments FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 6. ATTENDANCE LOGS
CREATE POLICY attendance_logs_select_scoped
  ON public.attendance_logs FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(attendance_logs.course_id)))
      OR ((SELECT public.is_student()) AND (SELECT public.is_own_student_record(attendance_logs.student_id)))
    )
  );

CREATE POLICY attendance_logs_insert_scoped
  ON public.attendance_logs FOR INSERT TO authenticated
  WITH CHECK (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_enrolled_pair(attendance_logs.course_id, attendance_logs.student_id)))
    )
  );

CREATE POLICY attendance_logs_update_scoped
  ON public.attendance_logs FOR UPDATE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(attendance_logs.course_id)))
    )
  )
  WITH CHECK (college_id = (SELECT public.current_college_id()));

CREATE POLICY attendance_logs_delete_admin
  ON public.attendance_logs FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 7. GRADES
CREATE POLICY grades_select_scoped
  ON public.grades FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(grades.course_id)))
      OR ((SELECT public.is_student()) AND (SELECT public.is_own_student_record(grades.student_id)))
    )
  );

CREATE POLICY grades_insert_scoped
  ON public.grades FOR INSERT TO authenticated
  WITH CHECK (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_enrolled_pair(grades.course_id, grades.student_id)))
    )
  );

CREATE POLICY grades_update_scoped
  ON public.grades FOR UPDATE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(grades.course_id)))
    )
  )
  WITH CHECK (college_id = (SELECT public.current_college_id()));

CREATE POLICY grades_delete_admin
  ON public.grades FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 8. TIMETABLE SLOTS
CREATE POLICY timetable_select_college
  ON public.timetable_slots FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
  );

CREATE POLICY timetable_admin_insert
  ON public.timetable_slots FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY timetable_admin_update
  ON public.timetable_slots FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY timetable_admin_delete
  ON public.timetable_slots FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 9. FEE INVOICES (Admin + Student self-only; Super Admin & Faculty BLOCKED)
CREATE POLICY fee_invoices_select_scoped
  ON public.fee_invoices FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_student()) AND (SELECT public.is_own_student_record(fee_invoices.student_id)))
    )
  );

CREATE POLICY fee_invoices_admin_insert
  ON public.fee_invoices FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY fee_invoices_admin_update
  ON public.fee_invoices FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY fee_invoices_admin_delete
  ON public.fee_invoices FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 10. NOTICES
CREATE POLICY notices_select_college
  ON public.notices FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
  );

CREATE POLICY notices_insert_staff
  ON public.notices FOR INSERT TO authenticated
  WITH CHECK (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND created_by = (SELECT auth.uid()))
    )
  );

CREATE POLICY notices_update_staff
  ON public.notices FOR UPDATE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND created_by = (SELECT auth.uid()))
    )
  )
  WITH CHECK (college_id = (SELECT public.current_college_id()));

CREATE POLICY notices_delete_staff
  ON public.notices FOR DELETE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND created_by = (SELECT auth.uid()))
    )
  );

-- 11. IMPORTANT CONTACTS
CREATE POLICY contacts_select_college
  ON public.important_contacts FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
  );

CREATE POLICY contacts_admin_insert
  ON public.important_contacts FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY contacts_admin_update
  ON public.important_contacts FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY contacts_admin_delete
  ON public.important_contacts FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 12. CAMPUS CONTENTS
CREATE POLICY campus_contents_select_college
  ON public.campus_contents FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
  );

CREATE POLICY campus_contents_insert_staff
  ON public.campus_contents FOR INSERT TO authenticated
  WITH CHECK (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND uploaded_by = (SELECT auth.uid()))
    )
  );

CREATE POLICY campus_contents_update_staff
  ON public.campus_contents FOR UPDATE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND uploaded_by = (SELECT auth.uid()))
    )
  )
  WITH CHECK (college_id = (SELECT public.current_college_id()));

CREATE POLICY campus_contents_delete_staff
  ON public.campus_contents FOR DELETE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND uploaded_by = (SELECT auth.uid()))
    )
  );

-- 13. CAMPUS MAP PINS
CREATE POLICY map_pins_select_college
  ON public.campus_map_pins FOR SELECT TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
  );

CREATE POLICY map_pins_admin_insert
  ON public.campus_map_pins FOR INSERT TO authenticated
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY map_pins_admin_update
  ON public.campus_map_pins FOR UPDATE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  WITH CHECK (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

CREATE POLICY map_pins_admin_delete
  ON public.campus_map_pins FOR DELETE TO authenticated
  USING (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()));

-- 14. AUDIT LOGS (Append-only via log_audit_event RPC; direct INSERT revoked)
CREATE POLICY audit_logs_select_scoped
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (SELECT public.is_super_admin())
    OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  );

-- 15. COLLEGE REQUESTS (Super Admin Approval Queue)
CREATE POLICY college_requests_super_admin_all
  ON public.college_requests FOR ALL TO authenticated
  USING ((SELECT public.is_super_admin()))
  WITH CHECK ((SELECT public.is_super_admin()));

-- 16. SCHEMA & TABLE PRIVILEGES
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

REVOKE INSERT ON public.audit_logs FROM authenticated, anon;
REVOKE INSERT ON public.college_requests FROM authenticated, anon;
GRANT SELECT, UPDATE, DELETE ON public.college_requests TO authenticated;
