-- 0010_bugfix_security_sync_and_rls.sql
-- Keep cached students.attendance_pct and students.fee_status synchronized on
-- attendance_logs / fee_invoices mutations, and tighten update WITH CHECK policies.

-- 1. Sync students.attendance_pct from attendance_logs (excluding 'excused' sessions)
CREATE OR REPLACE FUNCTION public.recompute_student_attendance_pct(p_student_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attended BIGINT := 0;
  v_held BIGINT := 0;
BEGIN
  IF p_student_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE status IN ('present', 'late')),
    COUNT(*) FILTER (WHERE status <> 'excused')
  INTO v_attended, v_held
  FROM public.attendance_logs
  WHERE student_id = p_student_id;

  UPDATE public.students
  SET attendance_pct = CASE
    WHEN v_held = 0 THEN 100.00
    ELSE ROUND((v_attended::numeric / v_held::numeric) * 100.0, 2)
  END
  WHERE id = p_student_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_student_attendance_pct()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recompute_student_attendance_pct(OLD.student_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.student_id IS DISTINCT FROM NEW.student_id THEN
    PERFORM public.recompute_student_attendance_pct(OLD.student_id);
  END IF;

  PERFORM public.recompute_student_attendance_pct(NEW.student_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_student_attendance_pct ON public.attendance_logs;
CREATE TRIGGER trg_sync_student_attendance_pct
  AFTER INSERT OR UPDATE OF status, student_id OR DELETE ON public.attendance_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_student_attendance_pct();

-- 2. Sync students.fee_status from fee_invoices
CREATE OR REPLACE FUNCTION public.recompute_student_fee_status(p_student_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cnt BIGINT := 0;
  v_has_overdue BOOLEAN := false;
  v_has_open BOOLEAN := false;
  v_total_paid BIGINT := 0;
  v_total_amount BIGINT := 0;
  v_next_status TEXT := 'paid';
BEGIN
  IF p_student_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*),
    COALESCE(BOOL_OR(status = 'overdue'), false),
    COALESCE(BOOL_OR(status IN ('pending', 'partial')), false),
    COALESCE(SUM(paid_cents), 0),
    COALESCE(SUM(amount_cents), 0)
  INTO v_cnt, v_has_overdue, v_has_open, v_total_paid, v_total_amount
  FROM public.fee_invoices
  WHERE student_id = p_student_id;

  IF v_cnt = 0 THEN
    v_next_status := 'paid';
  ELSIF v_has_overdue THEN
    v_next_status := 'overdue';
  ELSIF v_has_open OR v_total_paid < v_total_amount THEN
    v_next_status := CASE WHEN v_total_paid > 0 THEN 'partial' ELSE 'pending' END;
  ELSE
    v_next_status := 'paid';
  END IF;

  UPDATE public.students
  SET fee_status = v_next_status
  WHERE id = p_student_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_sync_student_fee_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.recompute_student_fee_status(OLD.student_id);
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.student_id IS DISTINCT FROM NEW.student_id THEN
    PERFORM public.recompute_student_fee_status(OLD.student_id);
  END IF;

  PERFORM public.recompute_student_fee_status(NEW.student_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_student_fee_status ON public.fee_invoices;
CREATE TRIGGER trg_sync_student_fee_status
  AFTER INSERT OR UPDATE OF status, paid_cents, amount_cents, student_id OR DELETE ON public.fee_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_sync_student_fee_status();

-- 3. Tighten UPDATE WITH CHECK policies so faculty cannot reassign rows to another course
DROP POLICY IF EXISTS attendance_logs_update_scoped ON public.attendance_logs;
CREATE POLICY attendance_logs_update_scoped
  ON public.attendance_logs FOR UPDATE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(attendance_logs.course_id)))
    )
  )
  WITH CHECK (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_enrolled_pair(attendance_logs.course_id, attendance_logs.student_id)))
    )
  );

DROP POLICY IF EXISTS grades_update_scoped ON public.grades;
CREATE POLICY grades_update_scoped
  ON public.grades FOR UPDATE TO authenticated
  USING (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_course(grades.course_id)))
    )
  )
  WITH CHECK (
    college_id = (SELECT public.current_college_id())
    AND (
      (SELECT public.is_college_admin())
      OR ((SELECT public.is_faculty()) AND (SELECT public.is_faculty_enrolled_pair(grades.course_id, grades.student_id)))
    )
  );
