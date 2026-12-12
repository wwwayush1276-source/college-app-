-- ============================================================================
-- CampusOS — Hardened Multi-Tenant Supabase Schema (supabase_schema.sql)
-- Execute this file in the Supabase SQL Editor before running scripts/seed_10k.mjs
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. COLLEGES (Tenants & Dynamic White-Label theme_config)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.colleges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 48),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  short_name TEXT NOT NULL CHECK (char_length(trim(short_name)) BETWEEN 2 AND 24),
  tagline TEXT NOT NULL DEFAULT 'Unified Campus Operating System' CHECK (char_length(tagline) <= 180),
  logo_url TEXT,
  map_image_url TEXT,
  campus_center JSONB NOT NULL DEFAULT '{"lat": 26.7314, "lng": 83.4332, "zoom": 17}'::jsonb,
  map_markers JSONB NOT NULL DEFAULT '[]'::jsonb,
  map_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  theme_config JSONB NOT NULL DEFAULT '{
    "layout_preset": "modern_dark",
    "font_pairing": "jakarta_mono",
    "palette": {
      "primary": "#6366f1",
      "secondary": "#10b981",
      "accent": "#38bdf8",
      "background": "#0b1120",
      "surface": "#111827",
      "surfaceMuted": "#1e293b",
      "text": "#f8fafc",
      "textMuted": "#94a3b8",
      "border": "#1e293b"
    }
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_colleges_theme_config_keys CHECK (
    theme_config ?& ARRAY['layout_preset', 'font_pairing', 'palette']
    AND (theme_config ->> 'layout_preset') IN ('modern_dark', 'classic_academic', 'minimalist_light')
    AND (theme_config ->> 'font_pairing') IN ('jakarta_mono', 'merriweather_source', 'dm_sans_inter')
    AND (theme_config -> 'palette') ?& ARRAY['primary', 'secondary', 'accent', 'background', 'surface', 'surfaceMuted', 'text', 'textMuted', 'border']
  )
);

CREATE INDEX IF NOT EXISTS idx_colleges_slug ON public.colleges USING btree (slug);
CREATE INDEX IF NOT EXISTS idx_colleges_status ON public.colleges USING btree (status);

DROP TRIGGER IF EXISTS trg_colleges_updated_at ON public.colleges;
CREATE TRIGGER trg_colleges_updated_at
  BEFORE UPDATE ON public.colleges
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. PROFILES (1-to-1 with auth.users, strict college_id & role binding)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  college_id UUID REFERENCES public.colleges(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'college_admin', 'super_admin')),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  department TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_profiles_college_role CHECK (
    (role = 'super_admin' AND college_id IS NULL)
    OR (role <> 'super_admin' AND college_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_profiles_college_id ON public.profiles USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_profiles_college_role ON public.profiles USING btree (college_id, role);
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_college_email ON public.profiles USING btree (college_id, lower(email)) WHERE college_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Sync college_id + role into auth.users.raw_app_meta_data for zero-join JWT RLS
CREATE OR REPLACE FUNCTION public.sync_profile_claims_to_jwt()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  UPDATE auth.users
  SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
    'college_id', NEW.college_id,
    'tenant_id', NEW.college_id,
    'role', NEW.role
  )
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_claims ON public.profiles;
CREATE TRIGGER trg_sync_profile_claims
  AFTER INSERT OR UPDATE OF college_id, role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_claims_to_jwt();

-- Prevent privilege escalation: clients can NEVER modify role or college_id
CREATE OR REPLACE FUNCTION public.prevent_profile_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.college_id IS DISTINCT FROM OLD.college_id)
     AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Security violation: role and college_id are immutable from client sessions';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_escalation();

-- Prevent college_admin from reactivating suspended colleges or altering slugs
CREATE OR REPLACE FUNCTION public.prevent_college_status_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.slug IS DISTINCT FROM OLD.slug)
     AND current_setting('role', true) <> 'service_role'
     AND COALESCE((SELECT auth.jwt()) -> 'app_metadata' ->> 'role', '') <> 'super_admin' THEN
    RAISE EXCEPTION 'Security violation: only platform super_admin can alter college status or slug';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_college_status_escalation ON public.colleges;
CREATE TRIGGER trg_prevent_college_status_escalation
  BEFORE UPDATE ON public.colleges
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_college_status_escalation();

-- ============================================================================
-- 3. STABLE RLS HELPER FUNCTIONS (Cached per-statement via select wrappers)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_college_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    COALESCE(
      (SELECT auth.jwt()) -> 'app_metadata' ->> 'college_id',
      (SELECT auth.jwt()) -> 'app_metadata' ->> 'tenant_id'
    ),
    ''
  )::uuid;
$$;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF((SELECT auth.jwt()) -> 'app_metadata' ->> 'role', '');
$$;

CREATE OR REPLACE FUNCTION public.is_active_college()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.colleges c
    WHERE c.id = (SELECT public.current_college_id())
      AND c.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT (SELECT public.current_app_role()) = 'super_admin'
     AND (SELECT public.current_college_id()) IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.is_college_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT (SELECT public.current_app_role()) = 'college_admin'
     AND (SELECT public.current_college_id()) IS NOT NULL
     AND (SELECT public.is_active_college());
$$;

CREATE OR REPLACE FUNCTION public.is_faculty()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT (SELECT public.current_app_role()) = 'faculty'
     AND (SELECT public.current_college_id()) IS NOT NULL
     AND (SELECT public.is_active_college());
$$;

CREATE OR REPLACE FUNCTION public.is_student()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT (SELECT public.current_app_role()) = 'student'
     AND (SELECT public.current_college_id()) IS NOT NULL
     AND (SELECT public.is_active_college());
$$;

-- ============================================================================
-- 4. STUDENTS TABLE (10,000+ Records / College + B-tree & GIN Indexes)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  roll_number TEXT NOT NULL CHECK (char_length(trim(roll_number)) BETWEEN 3 AND 32),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  branch TEXT NOT NULL CHECK (char_length(trim(branch)) BETWEEN 2 AND 80),
  semester INT NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 12),
  enrollment_year INT NOT NULL DEFAULT 2024 CHECK (enrollment_year BETWEEN 1990 AND 2100),
  cgpa NUMERIC(3,2) NOT NULL DEFAULT 0.00 CHECK (cgpa >= 0.00 AND cgpa <= 4.00),
  attendance_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (attendance_pct >= 0.00 AND attendance_pct <= 100.00),
  fee_status TEXT NOT NULL DEFAULT 'paid' CHECK (fee_status IN ('paid', 'pending', 'partial', 'overdue')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'probation', 'graduated', 'leave')),
  phone TEXT,
  guardian_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_students_college_roll UNIQUE (college_id, roll_number),
  CONSTRAINT uq_students_college_email UNIQUE (college_id, email),
  CONSTRAINT uq_students_college_user UNIQUE (college_id, user_id)
);

-- Required B-tree indexes across college_id, roll_number, full_name, branch, semester
CREATE INDEX IF NOT EXISTS idx_students_college_id ON public.students USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_students_roll_number ON public.students USING btree (roll_number);
CREATE INDEX IF NOT EXISTS idx_students_full_name ON public.students USING btree (full_name);
CREATE INDEX IF NOT EXISTS idx_students_branch ON public.students USING btree (branch);
CREATE INDEX IF NOT EXISTS idx_students_semester ON public.students USING btree (semester);
CREATE INDEX IF NOT EXISTS idx_students_college_name_id ON public.students USING btree (college_id, full_name ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_students_college_branch_sem ON public.students USING btree (college_id, branch, semester);
CREATE INDEX IF NOT EXISTS idx_students_user_id ON public.students USING btree (user_id) WHERE user_id IS NOT NULL;

-- Trigram GIN indexes for sub-100ms partial search
CREATE INDEX IF NOT EXISTS idx_students_full_name_trgm ON public.students USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_students_roll_number_trgm ON public.students USING gin (roll_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_students_email_trgm ON public.students USING gin (email gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_students_updated_at ON public.students;
CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. COURSES & ENROLLMENTS (Course-scoped Faculty Visibility)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (char_length(trim(code)) BETWEEN 2 AND 24),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  branch TEXT NOT NULL CHECK (char_length(trim(branch)) BETWEEN 2 AND 80),
  semester INT NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 12),
  credits INT NOT NULL DEFAULT 3 CHECK (credits BETWEEN 1 AND 8),
  faculty_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  room TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_courses_college_code UNIQUE (college_id, code)
);

CREATE INDEX IF NOT EXISTS idx_courses_college_id ON public.courses USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_courses_branch_sem ON public.courses USING btree (college_id, branch, semester);
CREATE INDEX IF NOT EXISTS idx_courses_faculty ON public.courses USING btree (college_id, faculty_id);

DROP TRIGGER IF EXISTS trg_courses_updated_at ON public.courses;
CREATE TRIGGER trg_courses_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_enrollments_college_course_student UNIQUE (college_id, course_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_college_id ON public.enrollments USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_course_student ON public.enrollments USING btree (college_id, course_id, student_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON public.enrollments USING btree (college_id, student_id);

-- ============================================================================
-- 6. ATTENDANCE LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.attendance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 240),
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_logs_session UNIQUE (college_id, course_id, student_id, session_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_logs_college_id ON public.attendance_logs USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_attendance_logs_course_date ON public.attendance_logs USING btree (college_id, course_id, session_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_logs_student ON public.attendance_logs USING btree (college_id, student_id, session_date DESC);

DROP TRIGGER IF EXISTS trg_attendance_logs_updated_at ON public.attendance_logs;
CREATE TRIGGER trg_attendance_logs_updated_at
  BEFORE UPDATE ON public.attendance_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. GRADES, TIMETABLE, FEE INVOICES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  assessment_title TEXT NOT NULL DEFAULT 'Final Course Grade' CHECK (char_length(trim(assessment_title)) BETWEEN 2 AND 100),
  score NUMERIC(5,2) NOT NULL CHECK (score >= 0 AND score <= 100),
  max_score NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (max_score > 0 AND max_score <= 1000),
  letter_grade TEXT NOT NULL CHECK (letter_grade IN ('A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F')),
  grade_points NUMERIC(3,2) NOT NULL CHECK (grade_points >= 0.00 AND grade_points <= 4.00),
  graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_grades_course_student_assessment UNIQUE (college_id, course_id, student_id, assessment_title)
);

CREATE INDEX IF NOT EXISTS idx_grades_college_id ON public.grades USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_grades_student ON public.grades USING btree (college_id, student_id);
CREATE INDEX IF NOT EXISTS idx_grades_course ON public.grades USING btree (college_id, course_id);

CREATE TABLE IF NOT EXISTS public.timetable_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room TEXT NOT NULL CHECK (char_length(trim(room)) BETWEEN 1 AND 60),
  slot_type TEXT NOT NULL DEFAULT 'lecture' CHECK (slot_type IN ('lecture', 'lab', 'seminar', 'tutorial')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_timetable_order CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_timetable_college_id ON public.timetable_slots USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_timetable_day ON public.timetable_slots USING btree (college_id, day_of_week, start_time);

CREATE TABLE IF NOT EXISTS public.fee_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  term TEXT NOT NULL CHECK (char_length(trim(term)) BETWEEN 2 AND 48),
  amount_cents INT NOT NULL CHECK (amount_cents > 0),
  paid_cents INT NOT NULL DEFAULT 0 CHECK (paid_cents >= 0 AND paid_cents <= amount_cents),
  due_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'paid', 'overdue')),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fee_invoices_college_id ON public.fee_invoices USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_student ON public.fee_invoices USING btree (college_id, student_id, due_date DESC);

DROP TRIGGER IF EXISTS trg_fee_invoices_updated_at ON public.fee_invoices;
CREATE TRIGGER trg_fee_invoices_updated_at
  BEFORE UPDATE ON public.fee_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 8. NOTICES, IMPORTANT CONTACTS, CAMPUS CONTENT & INTERACTIVE MAP PINS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'notice' CHECK (kind IN ('announcement', 'notice', 'event', 'important_info')),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 3 AND 4000),
  category TEXT NOT NULL DEFAULT 'General' CHECK (char_length(trim(category)) BETWEEN 2 AND 48),
  event_date TIMESTAMPTZ,
  location TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL DEFAULT 'Campus Administration',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notices_college_id ON public.notices USING btree (college_id);
CREATE INDEX IF NOT EXISTS idx_notices_college_kind ON public.notices USING btree (college_id, kind, is_pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.important_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (char_length(trim(label)) BETWEEN 2 AND 100),
  department_or_role TEXT NOT NULL CHECK (char_length(trim(department_or_role)) BETWEEN 2 AND 100),
  phone TEXT NOT NULL CHECK (char_length(trim(phone)) BETWEEN 3 AND 40),
  email TEXT,
  office_location TEXT,
  hours TEXT,
  is_emergency BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_contacts_college_id ON public.important_contacts USING btree (college_id, is_emergency DESC, sort_order ASC);

CREATE TABLE IF NOT EXISTS public.campus_contents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 500),
  category TEXT NOT NULL DEFAULT 'handbook' CHECK (category IN ('handbook', 'gallery', 'brochure', 'course_resource', 'policy')),
  file_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploader_name TEXT NOT NULL DEFAULT 'Campus Staff',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campus_contents_college_id ON public.campus_contents USING btree (college_id, category, created_at DESC);

CREATE TABLE IF NOT EXISTS public.campus_map_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  building_code TEXT NOT NULL CHECK (char_length(trim(building_code)) BETWEEN 1 AND 16),
  category TEXT NOT NULL DEFAULT 'academic' CHECK (category IN ('academic', 'lab', 'hostel', 'admin', 'cafeteria', 'auditorium', 'medical', 'sports')),
  x_percent NUMERIC(5,2) NOT NULL CHECK (x_percent >= 0 AND x_percent <= 100),
  y_percent NUMERIC(5,2) NOT NULL CHECK (y_percent >= 0 AND y_percent <= 100),
  description TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL DEFAULT '08:00 - 20:00',
  departments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_map_pins_college_id ON public.campus_map_pins USING btree (college_id, category);

-- ============================================================================
-- 9. AUDIT LOGS (Immutable Append-Only Security Trail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id UUID REFERENCES public.colleges(id) ON DELETE SET NULL,
  actor_user_id UUID,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL CHECK (char_length(trim(action)) BETWEEN 2 AND 80),
  target_type TEXT,
  target_id TEXT,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_college_id ON public.audit_logs USING btree (college_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_severity ON public.audit_logs USING btree (severity, created_at DESC);

-- ============================================================================
-- 9.5 NON-RECURSIVE SECURITY DEFINER RLS SCOPING HELPERS
-- Break circular RLS evaluation between students <-> enrollments <-> courses
-- ============================================================================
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

-- ============================================================================
-- 10. ROW-LEVEL SECURITY (Enabled on EVERY public table)
-- All policies wrap auth.uid() / helpers inside (select ...) for InitPlan caching
-- ============================================================================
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

-- COLLEGES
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

-- PROFILES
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

-- STUDENTS (Super Admin BLOCKED from PII; Student self-only; Faculty course-scoped)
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

-- COURSES
CREATE POLICY courses_tenant_select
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

-- ENROLLMENTS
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

-- ATTENDANCE LOGS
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

-- GRADES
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

-- TIMETABLE SLOTS
CREATE POLICY timetable_select_tenant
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

-- FEE INVOICES (Admin + Student self-only; Super Admin & Faculty BLOCKED)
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

-- NOTICES (Announcements, Notices, Events, Important Info)
CREATE POLICY notices_select_tenant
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

-- IMPORTANT CONTACTS
CREATE POLICY contacts_select_tenant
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

-- CAMPUS CONTENTS
CREATE POLICY campus_contents_select_tenant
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

-- CAMPUS MAP PINS
CREATE POLICY map_pins_select_tenant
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

-- AUDIT LOGS (Append-only: SELECT for admin/super_admin, INSERT via staff/RPC, zero UPDATE/DELETE)
CREATE POLICY audit_logs_select_scoped
  ON public.audit_logs FOR SELECT TO authenticated
  USING (
    (SELECT public.is_super_admin())
    OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_college_admin()))
  );

CREATE POLICY audit_logs_insert_scoped
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (
    actor_user_id = (SELECT auth.uid())
    AND (
      (SELECT public.is_super_admin())
      OR (college_id = (SELECT public.current_college_id()) AND (SELECT public.is_active_college()))
    )
  );

-- ============================================================================
-- 11. PUBLIC BRANDING, 25-ROW PAGINATED SEARCH & TELEMETRY RPCs
-- ============================================================================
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

-- 25 rows/page indexed search (SECURITY INVOKER enforces strict RLS!)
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

-- Aggregate-only Super Admin telemetry (zero student PII)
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

-- Tamper-proof audit logger RPC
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
  v_email TEXT := COALESCE((SELECT auth.jwt()) ->> 'email', p_metadata ->> 'attempted_email');
  v_college UUID := COALESCE((SELECT public.current_college_id()), p_college_id);
BEGIN
  IF p_action IS NULL OR char_length(trim(p_action)) < 2 THEN
    RAISE EXCEPTION 'Invalid audit action';
  END IF;

  IF p_severity NOT IN ('info', 'warning', 'critical') THEN
    RAISE EXCEPTION 'Invalid audit severity';
  END IF;

  IF v_uid IS NULL AND p_action NOT IN ('SECURITY_CROSS_TENANT_LOGIN_ATTEMPT', 'AUTH_LOGIN_FAILED') THEN
    RAISE EXCEPTION 'Unauthenticated audit logging restricted to security alerts';
  END IF;

  INSERT INTO public.audit_logs (
    college_id, actor_user_id, actor_email, actor_role,
    action, target_type, target_id, severity, metadata
  ) VALUES (
    v_college, v_uid, v_email, v_role,
    trim(p_action), p_target_type, p_target_id, p_severity, COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_audit_event(TEXT, TEXT, TEXT, TEXT, JSONB, UUID) TO anon, authenticated;

-- ============================================================================
-- 12. STORAGE BUCKETS & TENANT-ISOLATED OBJECT RLS
-- ============================================================================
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

CREATE POLICY campus_content_tenant_read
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

-- ============================================================================
-- 13. SCHEMA & TABLE PRIVILEGES (RLS still strictly governs authenticated)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- ============================================================================
-- 14. PUBLIC COLLEGE ONBOARDING REQUESTS (Super Admin Approval Queue)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.college_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  college_name TEXT NOT NULL CHECK (char_length(trim(college_name)) BETWEEN 2 AND 120),
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 48),
  short_name TEXT NOT NULL CHECK (char_length(trim(short_name)) BETWEEN 2 AND 24),
  tagline TEXT NOT NULL DEFAULT 'Unified Campus Operating System',
  layout_preset TEXT NOT NULL DEFAULT 'minimalist_light' CHECK (layout_preset IN ('modern_dark', 'classic_academic', 'minimalist_light')),
  font_pairing TEXT NOT NULL DEFAULT 'dm_sans_inter' CHECK (font_pairing IN ('jakarta_mono', 'merriweather_source', 'dm_sans_inter')),
  requester_name TEXT NOT NULL CHECK (char_length(trim(requester_name)) BETWEEN 2 AND 120),
  requester_email TEXT NOT NULL CHECK (requester_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  admin_password TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.college_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY college_requests_super_admin_all
  ON public.college_requests FOR ALL TO authenticated
  USING ((SELECT public.is_super_admin()))
  WITH CHECK ((SELECT public.is_super_admin()));

GRANT ALL ON public.college_requests TO service_role;
GRANT SELECT, UPDATE, DELETE ON public.college_requests TO authenticated;

