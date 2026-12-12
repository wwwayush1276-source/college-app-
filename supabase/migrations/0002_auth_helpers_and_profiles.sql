-- 0002_auth_helpers_and_profiles.sql
-- Profiles (1-to-1 with auth.users), JWT app_metadata claim sync, privilege-escalation
-- guard trigger, STABLE RLS helpers, and 10k+ indexed students table.

-- ============================================================================
-- 1. PROFILES (1-to-1 with auth.users, strict college_id & role binding)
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

-- ============================================================================
-- 2. STABLE RLS HELPER FUNCTIONS (Cached per-statement via select wrappers)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_college_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF((SELECT auth.jwt()) -> 'app_metadata' ->> 'college_id', '')::uuid;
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
-- 3. STUDENTS TABLE (10,000+ Records / College + B-tree & GIN Indexes)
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
