-- 0005_rpc_search_pagination_and_storage.sql
-- Public college branding RPCs, 25-row paginated search RPC, Super Admin aggregate
-- telemetry, hardened audit logger RPC, and college-isolated Storage buckets + RLS.

-- 1. Public pre-login college branding RPCs
CREATE OR REPLACE FUNCTION public.get_college_branding(p_slug TEXT)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  short_name TEXT,
  tagline TEXT,
  logo_url TEXT,
  map_image_url TEXT,
  status TEXT,
  theme_config JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id, c.slug, c.name, c.short_name, c.tagline,
    c.logo_url, c.map_image_url, c.status, c.theme_config
  FROM public.colleges c
  WHERE c.slug = lower(trim(p_slug))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.list_public_colleges()
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  short_name TEXT,
  tagline TEXT,
  logo_url TEXT,
  status TEXT,
  theme_config JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id, c.slug, c.name, c.short_name, c.tagline,
    c.logo_url, c.status, c.theme_config
  FROM public.colleges c
  ORDER BY c.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_college_branding(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_colleges() TO anon, authenticated;

-- 2. 25 rows/page indexed search (SECURITY INVOKER enforces strict RLS!)
CREATE OR REPLACE FUNCTION public.search_students_paginated(
  p_search TEXT DEFAULT NULL,
  p_branch TEXT DEFAULT NULL,
  p_semester INT DEFAULT NULL,
  p_fee_status TEXT DEFAULT NULL,
  p_sort_by TEXT DEFAULT 'name_asc',
  p_page INT DEFAULT 1,
  p_page_size INT DEFAULT 25,
  p_cursor_name TEXT DEFAULT NULL,
  p_cursor_id UUID DEFAULT NULL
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

GRANT EXECUTE ON FUNCTION public.search_students_paginated(TEXT, TEXT, INT, TEXT, TEXT, INT, INT, TEXT, UUID) TO authenticated;

-- 3. Distinct branches & semesters for current user's college (SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.get_college_student_facets()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'branches', COALESCE((
      SELECT jsonb_agg(b ORDER BY b)
      FROM (SELECT DISTINCT branch AS b FROM public.students) x
    ), '[]'::jsonb),
    'semesters', COALESCE((
      SELECT jsonb_agg(sem ORDER BY sem ASC)
      FROM (SELECT DISTINCT semester AS sem FROM public.students) y
    ), '[]'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_college_student_facets() TO authenticated;

-- 4. Aggregate-only Super Admin telemetry (zero student PII)
CREATE OR REPLACE FUNCTION public.get_platform_college_stats()
RETURNS TABLE (
  college_id UUID,
  student_count BIGINT,
  faculty_count BIGINT,
  course_count BIGINT,
  audit_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (SELECT public.is_super_admin()) THEN
    RAISE EXCEPTION 'Forbidden: Super Admin privileges required';
  END IF;

  RETURN QUERY
  SELECT
    c.id AS college_id,
    (SELECT COUNT(*) FROM public.students s WHERE s.college_id = c.id),
    (SELECT COUNT(*) FROM public.profiles p WHERE p.college_id = c.id AND p.role = 'faculty'),
    (SELECT COUNT(*) FROM public.courses crs WHERE crs.college_id = c.id),
    (SELECT COUNT(*) FROM public.audit_logs al WHERE al.college_id = c.id)
  FROM public.colleges c
  ORDER BY c.created_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_platform_college_stats() TO authenticated;

-- 5. Hardened Tamper-Proof Audit Logger RPC
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_action TEXT,
  p_target_type TEXT DEFAULT NULL,
  p_target_id TEXT DEFAULT NULL,
  p_severity TEXT DEFAULT 'info',
  p_metadata JSONB DEFAULT '{}'::jsonb,
  p_college_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_uid UUID := (SELECT auth.uid());
  v_role TEXT := COALESCE((SELECT public.current_app_role()), 'anonymous');
  v_email TEXT;
  v_college UUID;
  v_clean_meta JSONB := '{}'::jsonb;
  v_recent_count INT;
BEGIN
  IF p_action IS NULL OR char_length(trim(p_action)) < 2 THEN
    RAISE EXCEPTION 'Invalid audit action';
  END IF;

  IF p_severity NOT IN ('info', 'warning', 'critical') THEN
    RAISE EXCEPTION 'Invalid audit severity';
  END IF;

  IF v_uid IS NULL THEN
    IF trim(p_action) NOT IN ('SECURITY_CROSS_TENANT_LOGIN_ATTEMPT', 'AUTH_LOGIN_FAILED') THEN
      RAISE EXCEPTION 'Unauthenticated audit logging restricted to security alerts';
    END IF;

    IF p_college_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.colleges c WHERE c.id = p_college_id) THEN
        RAISE EXCEPTION 'Invalid college_id';
      END IF;
      v_college := p_college_id;
    ELSE
      v_college := NULL;
    END IF;

    IF p_metadata IS NOT NULL AND jsonb_typeof(p_metadata) = 'object' THEN
      IF jsonb_typeof(p_metadata -> 'attempted_email') = 'string'
         AND char_length(p_metadata ->> 'attempted_email') < 200 THEN
        v_clean_meta := v_clean_meta || jsonb_build_object('attempted_email', p_metadata ->> 'attempted_email');
      END IF;
      IF jsonb_typeof(p_metadata -> 'slug') = 'string'
         AND char_length(p_metadata ->> 'slug') < 200 THEN
        v_clean_meta := v_clean_meta || jsonb_build_object('slug', p_metadata ->> 'slug');
      END IF;
    END IF;

    v_email := v_clean_meta ->> 'attempted_email';

    IF v_email IS NOT NULL THEN
      SELECT count(*) INTO v_recent_count
      FROM public.audit_logs
      WHERE actor_user_id IS NULL
        AND actor_email = v_email
        AND created_at >= now() - interval '15 minutes';

      IF v_recent_count >= 10 THEN
        RAISE EXCEPTION 'Rate limit exceeded for anonymous audit events';
      END IF;
    END IF;
  ELSE
    v_college := (SELECT public.current_college_id());
    v_email := (SELECT auth.jwt()) ->> 'email';
    v_clean_meta := COALESCE(p_metadata, '{}'::jsonb);
  END IF;

  INSERT INTO public.audit_logs (
    college_id, actor_user_id, actor_email, actor_role,
    action, target_type, target_id, severity, metadata
  ) VALUES (
    v_college, v_uid, v_email, v_role,
    trim(p_action), p_target_type, p_target_id, p_severity, v_clean_meta
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_audit_event(TEXT, TEXT, TEXT, TEXT, JSONB, UUID) TO anon, authenticated;

-- 6. Supabase Storage Buckets & College-Scoped RLS
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'campus-assets',
    'campus-assets',
    true,
    5242880,
    ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
  ),
  (
    'campus-content',
    'campus-content',
    false,
    10485760,
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/csv', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  )
ON CONFLICT (id) DO NOTHING;

CREATE POLICY campus_assets_public_read
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'campus-assets');

CREATE POLICY campus_assets_admin_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campus-assets'
    AND (SELECT public.is_college_admin())
    AND (storage.foldername(name))[1] = (SELECT public.current_college_id())::text
  );

CREATE POLICY campus_assets_admin_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'campus-assets'
    AND (SELECT public.is_college_admin())
    AND (storage.foldername(name))[1] = (SELECT public.current_college_id())::text
  );

CREATE POLICY campus_assets_admin_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'campus-assets'
    AND (SELECT public.is_college_admin())
    AND (storage.foldername(name))[1] = (SELECT public.current_college_id())::text
  );

CREATE POLICY campus_content_college_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'campus-content'
    AND (SELECT public.is_active_college())
    AND NOT (SELECT public.is_super_admin())
    AND (storage.foldername(name))[1] = (SELECT public.current_college_id())::text
  );

CREATE POLICY campus_content_staff_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'campus-content'
    AND ((SELECT public.is_college_admin()) OR (SELECT public.is_faculty()))
    AND (storage.foldername(name))[1] = (SELECT public.current_college_id())::text
  );

CREATE POLICY campus_content_staff_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'campus-content'
    AND ((SELECT public.is_college_admin()) OR ((SELECT public.is_faculty()) AND owner = (SELECT auth.uid())))
    AND (storage.foldername(name))[1] = (SELECT public.current_college_id())::text
  );
