-- 0004_rls_policies.sql
-- Strict zero-join multi-tenant RLS, intra-tenant scoping, and Super Admin PII boundary.

-- Enable RLS on every table
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.important_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campus_map_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- =========================================================================
-- 1. TENANTS
-- =========================================================================
CREATE POLICY tenants_select_own_or_super
  ON public.tenants FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (id = public.current_tenant_id() AND status = 'active'::public.tenant_status)
  );

CREATE POLICY tenants_super_admin_insert
  ON public.tenants FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

CREATE POLICY tenants_super_admin_update
  ON public.tenants FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Guard: prevent college_admin from ever modifying tenant status or slug directly
CREATE OR REPLACE FUNCTION public.prevent_tenant_status_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.slug IS DISTINCT FROM OLD.slug)
     AND NOT public.is_super_admin()
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Only platform super admins can change tenant status or slug';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_tenant_status
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_tenant_status_escalation();

CREATE POLICY tenants_college_admin_update_branding
  ON public.tenants FOR UPDATE
  TO authenticated
  USING (id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (id = public.current_tenant_id() AND public.is_college_admin());

-- =========================================================================
-- 2. PROFILES
-- =========================================================================
CREATE POLICY profiles_select_scoped
  ON public.profiles FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR (tenant_id = public.current_tenant_id() AND public.is_college_admin())
    OR (tenant_id = public.current_tenant_id() AND public.is_active_tenant() AND role = 'faculty'::public.app_role)
    OR (public.is_super_admin() AND role IN ('college_admin'::public.app_role, 'super_admin'::public.app_role))
  );

-- Users can only update safe personal fields (full_name, avatar_url) on their own profile; never role or tenant_id
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id)
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Role and tenant assignment are immutable from client connections';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_profile_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

CREATE POLICY profiles_update_self
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- =========================================================================
-- 3. STUDENTS (Super Admin explicitly BLOCKED; Student self-only; Faculty course-scoped)
-- =========================================================================
CREATE POLICY students_admin_all
  ON public.students FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY students_student_select_own
  ON public.students FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_student()
    AND user_id = auth.uid()
  );

CREATE POLICY students_faculty_select_enrolled
  ON public.students FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1
      FROM public.enrollments e
      JOIN public.courses c ON c.id = e.course_id
      WHERE e.student_id = students.id
        AND e.tenant_id = public.current_tenant_id()
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  );

-- =========================================================================
-- 4. COURSES
-- =========================================================================
CREATE POLICY courses_tenant_select
  ON public.courses FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
  );

CREATE POLICY courses_admin_write
  ON public.courses FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

-- =========================================================================
-- 5. ENROLLMENTS
-- =========================================================================
CREATE POLICY enrollments_admin_all
  ON public.enrollments FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY enrollments_faculty_select_own_courses
  ON public.enrollments FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = enrollments.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  );

CREATE POLICY enrollments_student_select_own
  ON public.enrollments FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_student()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = enrollments.student_id
        AND s.tenant_id = public.current_tenant_id()
        AND s.user_id = auth.uid()
    )
  );

-- =========================================================================
-- 6. ATTENDANCE RECORDS
-- =========================================================================
CREATE POLICY attendance_admin_all
  ON public.attendance_records FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY attendance_faculty_select_own_courses
  ON public.attendance_records FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = attendance_records.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  );

CREATE POLICY attendance_faculty_insert_own_courses
  ON public.attendance_records FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      JOIN public.enrollments e ON e.course_id = c.id
      WHERE c.id = attendance_records.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
        AND e.student_id = attendance_records.student_id
        AND e.tenant_id = public.current_tenant_id()
    )
  );

CREATE POLICY attendance_faculty_update_own_courses
  ON public.attendance_records FOR UPDATE
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = attendance_records.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = attendance_records.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  );

CREATE POLICY attendance_student_select_own
  ON public.attendance_records FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_student()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = attendance_records.student_id
        AND s.tenant_id = public.current_tenant_id()
        AND s.user_id = auth.uid()
    )
  );

-- =========================================================================
-- 7. GRADES
-- =========================================================================
CREATE POLICY grades_admin_all
  ON public.grades FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY grades_faculty_select_own_courses
  ON public.grades FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = grades.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  );

CREATE POLICY grades_faculty_insert_own_courses
  ON public.grades FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      JOIN public.enrollments e ON e.course_id = c.id
      WHERE c.id = grades.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
        AND e.student_id = grades.student_id
        AND e.tenant_id = public.current_tenant_id()
    )
  );

CREATE POLICY grades_faculty_update_own_courses
  ON public.grades FOR UPDATE
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = grades.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  )
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = grades.course_id
        AND c.tenant_id = public.current_tenant_id()
        AND c.faculty_id = auth.uid()
    )
  );

CREATE POLICY grades_student_select_own
  ON public.grades FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_student()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = grades.student_id
        AND s.tenant_id = public.current_tenant_id()
        AND s.user_id = auth.uid()
    )
  );

-- =========================================================================
-- 8. TIMETABLE SLOTS
-- =========================================================================
CREATE POLICY timetable_tenant_select
  ON public.timetable_slots FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
  );

CREATE POLICY timetable_admin_all
  ON public.timetable_slots FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

-- =========================================================================
-- 9. FEE INVOICES (Admin + Student self-only; Super Admin & Faculty BLOCKED)
-- =========================================================================
CREATE POLICY fees_admin_all
  ON public.fee_invoices FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY fees_student_select_own
  ON public.fee_invoices FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_student()
    AND EXISTS (
      SELECT 1 FROM public.students s
      WHERE s.id = fee_invoices.student_id
        AND s.tenant_id = public.current_tenant_id()
        AND s.user_id = auth.uid()
    )
  );

-- =========================================================================
-- 10. NOTICES, EVENTS & IMPORTANT CONTACTS
-- =========================================================================
CREATE POLICY notices_tenant_select
  ON public.notices_events FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
  );

CREATE POLICY notices_admin_all
  ON public.notices_events FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY notices_faculty_insert
  ON public.notices_events FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND created_by = auth.uid()
  );

CREATE POLICY notices_faculty_delete_own
  ON public.notices_events FOR DELETE
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND created_by = auth.uid()
  );

CREATE POLICY contacts_tenant_select
  ON public.important_contacts FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
  );

CREATE POLICY contacts_admin_all
  ON public.important_contacts FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

-- =========================================================================
-- 11. CAMPUS CONTENT REPOSITORY (Admin + Faculty upload; Students read-only)
-- =========================================================================
CREATE POLICY campus_contents_tenant_select
  ON public.campus_contents FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
  );

CREATE POLICY campus_contents_admin_all
  ON public.campus_contents FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

CREATE POLICY campus_contents_faculty_insert
  ON public.campus_contents FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND uploaded_by = auth.uid()
  );

CREATE POLICY campus_contents_faculty_delete_own
  ON public.campus_contents FOR DELETE
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_faculty()
    AND uploaded_by = auth.uid()
  );

-- =========================================================================
-- 12. INTERACTIVE CAMPUS MAP PINS
-- =========================================================================
CREATE POLICY map_pins_tenant_select
  ON public.campus_map_pins FOR SELECT
  TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
  );

CREATE POLICY map_pins_admin_all
  ON public.campus_map_pins FOR ALL
  TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.is_college_admin());

-- =========================================================================
-- 13. AUDIT LOGS (Append-only; zero UPDATE/DELETE)
-- =========================================================================
CREATE POLICY audit_logs_select_scoped
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (tenant_id = public.current_tenant_id() AND public.is_college_admin())
  );
