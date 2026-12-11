-- 0003_academic_and_campus_tables.sql
-- Complete academic, campus operations, content, interactive map, and immutable audit log schema.

-- 1. Courses
CREATE TABLE public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (char_length(trim(code)) BETWEEN 2 AND 24),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  department TEXT NOT NULL CHECK (char_length(trim(department)) BETWEEN 2 AND 80),
  credits INT NOT NULL DEFAULT 3 CHECK (credits BETWEEN 1 AND 8),
  semester INT NOT NULL DEFAULT 1 CHECK (semester BETWEEN 1 AND 12),
  faculty_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  room TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_courses_tenant_code UNIQUE (tenant_id, code)
);

CREATE INDEX idx_courses_tenant_faculty ON public.courses (tenant_id, faculty_id);
CREATE INDEX idx_courses_tenant_dept ON public.courses (tenant_id, department);

CREATE TRIGGER trg_courses_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Enrollments
CREATE TABLE public.enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_enrollments_tenant_course_student UNIQUE (tenant_id, course_id, student_id)
);

CREATE INDEX idx_enrollments_tenant_course ON public.enrollments (tenant_id, course_id);
CREATE INDEX idx_enrollments_tenant_student ON public.enrollments (tenant_id, student_id);

-- 3. Attendance Records
CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'late', 'excused');

CREATE TABLE public.attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_date DATE NOT NULL,
  status public.attendance_status NOT NULL,
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 240),
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_attendance_session UNIQUE (tenant_id, course_id, student_id, session_date)
);

CREATE INDEX idx_attendance_tenant_course_date ON public.attendance_records (tenant_id, course_id, session_date DESC);
CREATE INDEX idx_attendance_tenant_student ON public.attendance_records (tenant_id, student_id, session_date DESC);

CREATE TRIGGER trg_attendance_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Grades & Transcripts
CREATE TABLE public.grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  assessment_title TEXT NOT NULL DEFAULT 'Final Course Grade' CHECK (char_length(trim(assessment_title)) BETWEEN 2 AND 100),
  score NUMERIC(5,2) NOT NULL CHECK (score >= 0 AND score <= 100),
  max_score NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (max_score > 0 AND max_score <= 1000),
  letter_grade TEXT NOT NULL CHECK (letter_grade IN ('A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D', 'F')),
  grade_points NUMERIC(3,2) NOT NULL CHECK (grade_points >= 0.00 AND grade_points <= 4.00),
  graded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_grades_course_student_assessment UNIQUE (tenant_id, course_id, student_id, assessment_title)
);

CREATE INDEX idx_grades_tenant_student ON public.grades (tenant_id, student_id);
CREATE INDEX idx_grades_tenant_course ON public.grades (tenant_id, course_id);

-- 5. Timetable / Class Schedule
CREATE TYPE public.slot_kind AS ENUM ('lecture', 'lab', 'seminar', 'tutorial');

CREATE TABLE public.timetable_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room TEXT NOT NULL CHECK (char_length(trim(room)) BETWEEN 1 AND 60),
  slot_type public.slot_kind NOT NULL DEFAULT 'lecture',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_timetable_time_order CHECK (end_time > start_time)
);

CREATE INDEX idx_timetable_tenant_day ON public.timetable_slots (tenant_id, day_of_week, start_time);
CREATE INDEX idx_timetable_course ON public.timetable_slots (tenant_id, course_id);

-- 6. Fees & Billing Ledger
CREATE TYPE public.fee_status AS ENUM ('pending', 'partial', 'paid', 'overdue');

CREATE TABLE public.fee_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  term TEXT NOT NULL CHECK (char_length(trim(term)) BETWEEN 2 AND 48),
  amount_cents INT NOT NULL CHECK (amount_cents > 0),
  paid_cents INT NOT NULL DEFAULT 0 CHECK (paid_cents >= 0 AND paid_cents <= amount_cents),
  due_date DATE NOT NULL,
  status public.fee_status NOT NULL DEFAULT 'pending',
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_fees_tenant_student ON public.fee_invoices (tenant_id, student_id, due_date DESC);
CREATE INDEX idx_fees_tenant_status ON public.fee_invoices (tenant_id, status);

CREATE TRIGGER trg_fees_updated_at
  BEFORE UPDATE ON public.fee_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 7. Announcements, Notices, Events & Important Campus Info
CREATE TYPE public.notice_kind AS ENUM ('announcement', 'notice', 'event', 'important_info');

CREATE TABLE public.notices_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  kind public.notice_kind NOT NULL DEFAULT 'announcement',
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

CREATE INDEX idx_notices_tenant_kind_created ON public.notices_events (tenant_id, kind, is_pinned DESC, created_at DESC);

-- 8. Important Campus Contacts / Quick Info Directory
CREATE TABLE public.important_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (char_length(trim(label)) BETWEEN 2 AND 100),
  department_or_role TEXT NOT NULL CHECK (char_length(trim(department_or_role)) BETWEEN 2 AND 100),
  phone TEXT NOT NULL CHECK (char_length(trim(phone)) BETWEEN 3 AND 40),
  email TEXT,
  office_location TEXT,
  hours TEXT,
  is_emergency BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE INDEX idx_contacts_tenant ON public.important_contacts (tenant_id, is_emergency DESC, sort_order ASC);

-- 9. Campus Content Uploads (Brochures, Handbooks, Gallery, Course Resources)
CREATE TYPE public.content_category AS ENUM ('handbook', 'gallery', 'brochure', 'course_resource', 'policy');

CREATE TABLE public.campus_contents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 500),
  category public.content_category NOT NULL DEFAULT 'handbook',
  file_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  uploader_name TEXT NOT NULL DEFAULT 'Staff',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_campus_contents_tenant ON public.campus_contents (tenant_id, category, created_at DESC);

-- 10. Interactive Campus Map Pins
CREATE TYPE public.map_pin_category AS ENUM (
  'academic',
  'lab',
  'hostel',
  'admin',
  'cafeteria',
  'auditorium',
  'medical',
  'sports'
);

CREATE TABLE public.campus_map_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 100),
  building_code TEXT NOT NULL CHECK (char_length(trim(building_code)) BETWEEN 1 AND 16),
  category public.map_pin_category NOT NULL DEFAULT 'academic',
  x_percent NUMERIC(5,2) NOT NULL CHECK (x_percent >= 0 AND x_percent <= 100),
  y_percent NUMERIC(5,2) NOT NULL CHECK (y_percent >= 0 AND y_percent <= 100),
  description TEXT NOT NULL DEFAULT '',
  hours TEXT NOT NULL DEFAULT '08:00 - 20:00',
  departments TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_map_pins_tenant ON public.campus_map_pins (tenant_id, category);

-- 11. Immutable Audit Logs (append-only)
CREATE TYPE public.audit_severity AS ENUM ('info', 'warning', 'critical');

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE SET NULL,
  actor_user_id UUID,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL CHECK (char_length(trim(action)) BETWEEN 2 AND 80),
  target_type TEXT,
  target_id TEXT,
  severity public.audit_severity NOT NULL DEFAULT 'info',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_tenant_created ON public.audit_logs (tenant_id, created_at DESC);
CREATE INDEX idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX idx_audit_logs_severity ON public.audit_logs (severity, created_at DESC);
