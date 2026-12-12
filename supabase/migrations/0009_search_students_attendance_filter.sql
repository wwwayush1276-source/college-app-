-- 0009_search_students_attendance_filter.sql
-- Add optional p_max_attendance_pct filter and attendance_asc sort to search_students_paginated.

CREATE INDEX IF NOT EXISTS idx_students_college_attendance
  ON public.students USING btree (college_id, attendance_pct ASC, id ASC);

DROP FUNCTION IF EXISTS public.search_students_paginated(
  TEXT, TEXT, INT, TEXT, TEXT, INT, INT, TEXT, UUID
);

CREATE OR REPLACE FUNCTION public.search_students_paginated(
  p_search TEXT DEFAULT NULL,
  p_branch TEXT DEFAULT NULL,
  p_semester INT DEFAULT NULL,
  p_fee_status TEXT DEFAULT NULL,
  p_sort_by TEXT DEFAULT 'name_asc',
  p_page INT DEFAULT 1,
  p_page_size INT DEFAULT 25,
  p_cursor_name TEXT DEFAULT NULL,
  p_cursor_id UUID DEFAULT NULL,
  p_max_attendance_pct NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_search TEXT := NULLIF(trim(p_search), '');
  v_branch TEXT := NULLIF(trim(p_branch), '');
  v_page INT := GREATEST(1, COALESCE(p_page, 1));
  v_limit INT := LEAST(25, GREATEST(5, COALESCE(p_page_size, 25)));
  v_offset INT := (v_page - 1) * v_limit;
  v_total BIGINT := 0;
  v_items JSONB;
BEGIN
  SELECT COUNT(*)
  INTO v_total
  FROM public.students s
  WHERE (v_branch IS NULL OR s.branch = v_branch)
    AND (p_semester IS NULL OR s.semester = p_semester)
    AND (p_fee_status IS NULL OR s.fee_status = p_fee_status)
    AND (p_max_attendance_pct IS NULL OR s.attendance_pct < p_max_attendance_pct)
    AND (
      v_search IS NULL
      OR s.full_name ILIKE '%' || v_search || '%'
      OR s.roll_number ILIKE '%' || v_search || '%'
      OR s.email ILIKE '%' || v_search || '%'
    );

  IF p_sort_by = 'name_asc' AND p_cursor_name IS NOT NULL AND p_cursor_id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_items
    FROM (
      SELECT
        s.id, s.college_id, s.user_id, s.roll_number, s.full_name, s.email,
        s.branch, s.semester, s.enrollment_year, s.cgpa, s.attendance_pct,
        s.fee_status, s.status, s.created_at
      FROM public.students s
      WHERE (v_branch IS NULL OR s.branch = v_branch)
        AND (p_semester IS NULL OR s.semester = p_semester)
        AND (p_fee_status IS NULL OR s.fee_status = p_fee_status)
        AND (p_max_attendance_pct IS NULL OR s.attendance_pct < p_max_attendance_pct)
        AND (
          v_search IS NULL
          OR s.full_name ILIKE '%' || v_search || '%'
          OR s.roll_number ILIKE '%' || v_search || '%'
          OR s.email ILIKE '%' || v_search || '%'
        )
        AND (s.full_name, s.id) > (p_cursor_name, p_cursor_id)
      ORDER BY s.full_name ASC, s.id ASC
      LIMIT v_limit
    ) t;
  ELSE
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_items
    FROM (
      SELECT
        s.id, s.college_id, s.user_id, s.roll_number, s.full_name, s.email,
        s.branch, s.semester, s.enrollment_year, s.cgpa, s.attendance_pct,
        s.fee_status, s.status, s.created_at
      FROM public.students s
      WHERE (v_branch IS NULL OR s.branch = v_branch)
        AND (p_semester IS NULL OR s.semester = p_semester)
        AND (p_fee_status IS NULL OR s.fee_status = p_fee_status)
        AND (p_max_attendance_pct IS NULL OR s.attendance_pct < p_max_attendance_pct)
        AND (
          v_search IS NULL
          OR s.full_name ILIKE '%' || v_search || '%'
          OR s.roll_number ILIKE '%' || v_search || '%'
          OR s.email ILIKE '%' || v_search || '%'
        )
      ORDER BY
        CASE WHEN p_sort_by = 'name_asc' THEN s.full_name END ASC,
        CASE WHEN p_sort_by = 'name_desc' THEN s.full_name END DESC,
        CASE WHEN p_sort_by = 'cgpa_desc' THEN s.cgpa END DESC,
        CASE WHEN p_sort_by = 'roll_asc' THEN s.roll_number END ASC,
        CASE WHEN p_sort_by = 'attendance_asc' THEN s.attendance_pct END ASC,
        s.id ASC
      LIMIT v_limit
      OFFSET v_offset
    ) t;
  END IF;

  RETURN jsonb_build_object(
    'items', v_items,
    'total_count', v_total,
    'page', v_page,
    'page_size', v_limit
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.search_students_paginated(
  TEXT, TEXT, INT, TEXT, TEXT, INT, INT, TEXT, UUID, NUMERIC
) TO authenticated;
