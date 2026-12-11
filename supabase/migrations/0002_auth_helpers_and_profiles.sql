-- 0002_auth_helpers_and_profiles.sql
-- Zero-join JWT RLS helpers, profiles, 10k+ indexed students table, and app_metadata claim sync.

-- 1. Profiles (1-to-1 with auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  department TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Super Admin has NULL tenant_id; all college roles MUST belong to a tenant
  CONSTRAINT profiles_tenant_role_check CHECK (
    (role = 'super_admin' AND tenant_id IS NULL) OR
    (role <> 'super_admin' AND tenant_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX idx_profiles_tenant_email ON public.profiles (tenant_id, lower(email)) WHERE tenant_id IS NOT NULL;
CREATE INDEX idx_profiles_tenant_role ON public.profiles (tenant_id, role);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Sync tenant_id + role into auth.users.raw_app_meta_data for fast zero-join JWT RLS
CREATE OR REPLACE FUNCTION public.sync_profile_to_auth_app_metadata()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  UPDATE auth.users
  SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
    'tenant_id', NEW.tenant_id,
    'role', NEW.role::text
  )
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_profile_app_metadata
  AFTER INSERT OR UPDATE OF tenant_id, role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_to_auth_app_metadata();

-- 3. STABLE RLS helper functions reading JWT app_metadata (zero per-row join overhead)
CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')::uuid;
$$;

CREATE OR REPLACE FUNCTION public.current_role()
RETURNS public.app_role
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(auth.jwt() -> 'app_metadata' ->> 'role', '')::public.app_role;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.current_role() = 'super_admin'::public.app_role
     AND public.current_tenant_id() IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.is_active_tenant()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenants t
    WHERE t.id = public.current_tenant_id()
      AND t.status = 'active'::public.tenant_status
  );
$$;

CREATE OR REPLACE FUNCTION public.is_college_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.current_role() = 'college_admin'::public.app_role
     AND public.current_tenant_id() IS NOT NULL
     AND public.is_active_tenant();
$$;

CREATE OR REPLACE FUNCTION public.is_faculty()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.current_role() = 'faculty'::public.app_role
     AND public.current_tenant_id() IS NOT NULL
     AND public.is_active_tenant();
$$;

CREATE OR REPLACE FUNCTION public.is_student()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT public.current_role() = 'student'::public.app_role
     AND public.current_tenant_id() IS NOT NULL
     AND public.is_active_tenant();
$$;

-- 4. Students directory table (engineered for 10,000+ rows per tenant)
CREATE TYPE public.student_status AS ENUM (
  'active',
  'probation',
  'graduated',
  'leave'
);

CREATE TABLE public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  student_code TEXT NOT NULL CHECK (char_length(trim(student_code)) BETWEEN 3 AND 32),
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  department TEXT NOT NULL CHECK (char_length(trim(department)) BETWEEN 2 AND 80),
  enrollment_year INT NOT NULL CHECK (enrollment_year BETWEEN 1990 AND 2100),
  semester INT NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 12),
  status public.student_status NOT NULL DEFAULT 'active',
  gpa NUMERIC(3,2) NOT NULL DEFAULT 0.00 CHECK (gpa >= 0.00 AND gpa <= 4.00),
  phone TEXT,
  guardian_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_students_tenant_code UNIQUE (tenant_id, student_code),
  CONSTRAINT uq_students_tenant_email UNIQUE (tenant_id, email),
  CONSTRAINT uq_students_tenant_user UNIQUE (tenant_id, user_id)
);

-- Composite B-tree indexes for keyset pagination & multi-facet filtering at 10k+ scale
CREATE INDEX idx_students_tenant_id_keyset ON public.students (tenant_id, created_at DESC, id DESC);
CREATE INDEX idx_students_tenant_name_keyset ON public.students (tenant_id, full_name ASC, id ASC);
CREATE INDEX idx_students_tenant_dept_year ON public.students (tenant_id, department, enrollment_year, status);
CREATE INDEX idx_students_user_id ON public.students (user_id) WHERE user_id IS NOT NULL;

-- GIN trigram indexes for sub-100ms ILIKE / partial search across 10k+ records
CREATE INDEX idx_students_full_name_trgm ON public.students USING gin (full_name gin_trgm_ops);
CREATE INDEX idx_students_email_trgm ON public.students USING gin (email gin_trgm_ops);
CREATE INDEX idx_students_code_trgm ON public.students USING gin (student_code gin_trgm_ops);

CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
