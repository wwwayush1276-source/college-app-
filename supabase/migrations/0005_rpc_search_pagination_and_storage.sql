-- 0005_rpc_search_pagination_and_storage.sql
-- High-scale student search/pagination RPC, Super Admin aggregate stats RPC,
-- tamper-proof audit logger RPC, and tenant-isolated Supabase Storage buckets + RLS.

-- 1. High-scale Student Search & Keyset/Page-Jump RPC (SECURITY INVOKER: enforces strict RLS!)
CREATE OR REPLACE FUNCTION public.search_students_paginated(
  p_search TEXT DEFAULT NULL,
  p_department TEXT DEFAULT NULL,
  p_year INT DEFAULT NULL,
  p_status public.student_status DEFAULT NULL,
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
  v_dept TEXT := NULLIF(trim(p_department), '');
  v_page INT := GREATEST(1, COALESCE(p_page, 1));
  v_limit INT := LEAST(100, GREATEST(5, COALESCE(p_page_size, 25)));
  v_offset INT := (v_page - 1) * v_limit;
  v_total BIGINT := 0;
  v_items JSONB;
BEGIN
  -- Total count (uses composite / pg_trgm indexes + RLS tenant filter)
  SELECT COUNT(*)
  INTO v_total
  FROM public.students s
  WHERE (v_dept IS NULL OR s.department = v_dept)
    AND (p_year IS NULL OR s.enrollment_year = p_year)
    AND (p_status IS NULL OR s.status = p_status)
    AND (
      v_search IS NULL
      OR s.full_name ILIKE '%' || v_search || '%'
      OR s.email ILIKE '%' || v_search || '%'
      OR s.student_code ILIKE '%' || v_search || '%'
    );

  IF p_sort_by = 'name_asc' AND p_cursor_name IS NOT NULL AND p_cursor_id IS NOT NULL THEN
    -- True keyset cursor path (O(1) seek via idx_students_tenant_name_keyset)
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_items
    FROM (
      SELECT
        s.id, s.tenant_id, s.user_id, s.student_code, s.full_name, s.email,
        s.department, s.enrollment_year, s.semester, s.status, s.gpa, s.phone,
        s.guardian_name, s.created_at
      FROM public.students s
      WHERE (v_dept IS NULL OR s.department = v_dept)
        AND (p_year IS NULL OR s.enrollment_year = p_year)
        AND (p_status IS NULL OR s.status = p_status)
        AND (
          v_search IS NULL
          OR s.full_name ILIKE '%' || v_search || '%'
          OR s.email ILIKE '%' || v_search || '%'
          OR s.student_code ILIKE '%' || v_search || '%'
        )
        AND (s.full_name, s.id) > (p_cursor_name, p_cursor_id)
      ORDER BY s.full_name ASC, s.id ASC
      LIMIT v_limit
    ) t;
  ELSE
    -- Indexed page-jump path
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_items
    FROM (
      SELECT
        s.id, s.tenant_id, s.user_id, s.student_code, s.full_name, s.email,
        s.department, s.enrollment_year, s.semester, s.status, s.gpa, s.phone,
        s.guardian_name, s.created_at
      FROM public.students s
      WHERE (v_dept IS NULL OR s.department = v_dept)
        AND (p_year IS NULL OR s.enrollment_year = p_year)
        AND (p_status IS NULL OR s.status = p_status)
        AND (
          v_search IS NULL
          OR s.full_name ILIKE '%' || v_search || '%'
          OR s.email ILIKE '%' || v_search || '%'
          OR s.student_code ILIKE '%' || v_search || '%'
        )
      ORDER BY
        CASE WHEN p_sort_by = 'name_asc' THEN s.full_name END ASC,
        CASE WHEN p_sort_by = 'name_desc' THEN s.full_name END DESC,
        CASE WHEN p_sort_by = 'gpa_desc' THEN s.gpa END DESC,
        CASE WHEN p_sort_by = 'newest' THEN s.created_at END DESC,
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

GRANT EXECUTE ON FUNCTION public.search_students_paginated(TEXT, TEXT, INT, public.student_status, TEXT, INT, INT, TEXT, UUID) TO authenticated;

-- 2. Distinct departments & counts for current user's tenant (SECURITY INVOKER)
CREATE OR REPLACE FUNCTION public.get_tenant_student_facets()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'departments', COALESCE((
      SELECT jsonb_agg(dept ORDER BY dept)
      FROM (SELECT DISTINCT department AS dept FROM public.students) d
    ), '[]'::jsonb),
    'years', COALESCE((
      SELECT jsonb_agg(yr ORDER BY yr DESC)
      FROM (SELECT DISTINCT enrollment_year AS yr FROM public.students) y
    ), '[]'::jsonb)
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_tenant_student_facets() TO authenticated;

-- 3. Super Admin aggregate-only telemetry (explicitly zero student PII)
CREATE OR REPLACE FUNCTION public.get_platform_tenant_stats()
RETURNS TABLE (
  tenant_id UUID,
  student_count BIGINT,
  faculty_count BIGINT,
  course_count BIGINT,
  content_count BIGINT,
  audit_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Super Admin privileges required';
  END IF;

  RETURN QUERY
  SELECT
    t.id AS tenant_id,
    (SELECT COUNT(*) FROM public.students s WHERE s.tenant_id = t.id) AS student_count,
    (SELECT COUNT(*) FROM public.profiles p WHERE p.tenant_id = t.id AND p.role = 'faculty') AS faculty_count,
    (SELECT COUNT(*) FROM public.courses c WHERE c.tenant_id = t.id) AS course_count,
    (SELECT COUNT(*) FROM public.campus_contents cc WHERE cc.tenant_id = t.id) AS content_count,
    (SELECT COUNT(*) FROM public.audit_logs al WHERE al.tenant_id = t.id) AS audit_count
  FROM public.tenants t
  ORDER BY t.created_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_platform_tenant_stats() TO authenticated;

-- 4. Safe Audit Logger RPC (prevents client spoofing of actor_user_id)
CREATE OR REPLACE FUNCTION public.log_audit_event(
  p_action TEXT,
  p_target_type TEXT DEFAULT NULL,
  p_target_id TEXT DEFAULT NULL,
  p_severity public.audit_severity DEFAULT 'info',
  p_metadata JSONB DEFAULT '{}'::jsonb,
  p_tenant_id UUID DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_uid UUID := auth.uid();
  v_role TEXT := COALESCE(public.current_role()::text, 'anonymous');
  v_email TEXT := COALESCE(auth.jwt() ->> 'email', p_metadata ->> 'attempted_email');
  v_tenant UUID := COALESCE(public.current_tenant_id(), p_tenant_id);
BEGIN
  IF p_action IS NULL OR char_length(trim(p_action)) < 2 THEN
    RAISE EXCEPTION 'Invalid audit action';
  END IF;

  -- Restrict anonymous callers strictly to cross-tenant/auth security alerts
  IF v_uid IS NULL AND p_action NOT IN ('SECURITY_CROSS_TENANT_LOGIN_ATTEMPT', 'AUTH_LOGIN_FAILED') THEN
    RAISE EXCEPTION 'Unauthenticated audit logging restricted to security events';
  END IF;

  INSERT INTO public.audit_logs (
    tenant_id,
    actor_user_id,
    actor_email,
    actor_role,
    action,
    target_type,
    target_id,
    severity,
    metadata
  ) VALUES (
    v_tenant,
    v_uid,
    v_email,
    v_role,
    trim(p_action),
    p_target_type,
    p_target_id,
    p_severity,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_audit_event(TEXT, TEXT, TEXT, public.audit_severity, JSONB, UUID) TO anon, authenticated;

-- 5. Supabase Storage Buckets & Tenant-Scoped RLS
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

-- Storage RLS for campus-assets (public branding logos/maps; writes only by college_admin inside {tenant_id}/)
CREATE POLICY campus_assets_public_read
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'campus-assets');

CREATE POLICY campus_assets_admin_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'campus-assets'
    AND public.is_college_admin()
    AND (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

CREATE POLICY campus_assets_admin_update
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'campus-assets'
    AND public.is_college_admin()
    AND (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

CREATE POLICY campus_assets_admin_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'campus-assets'
    AND public.is_college_admin()
    AND (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

-- Storage RLS for campus-content (private bucket; read scoped to active tenant members; write scoped to admin + faculty)
CREATE POLICY campus_content_tenant_read
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'campus-content'
    AND public.is_active_tenant()
    AND NOT public.is_super_admin()
    AND (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

CREATE POLICY campus_content_staff_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'campus-content'
    AND (public.is_college_admin() OR public.is_faculty())
    AND (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

CREATE POLICY campus_content_staff_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'campus-content'
    AND (public.is_college_admin() OR (public.is_faculty() AND owner = auth.uid()))
    AND (storage.foldername(name))[1] = public.current_tenant_id()::text
  );
