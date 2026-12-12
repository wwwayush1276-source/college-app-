-- 0003_academic_and_campus_tables.sql
-- Academic, campus operations, content, map pins, audit logs, and college onboarding requests.

-- 1. Courses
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

-- 2. Enrollments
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

-- 3. Attendance Logs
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

-- 4. Grades & Transcripts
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

-- 5. Timetable Slots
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

-- 6. Fee Invoices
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

-- 7. Notices (Announcements, Notices, Events & Important Info)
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

-- 8. Important Contacts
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

-- 9. Campus Contents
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

-- 10. Campus Map Pins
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

-- 11. Audit Logs (Immutable Append-Only Security Trail)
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

-- 12. Public College Onboarding Requests (Super Admin Approval Queue)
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
  ip TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_college_requests_email_created ON public.college_requests (requester_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_college_requests_ip_created ON public.college_requests (ip, created_at DESC);
