-- supabase/seed.sql
-- WARNING: Development/hackathon seed data only. These demo accounts and passwords
-- MUST NEVER exist in production.
-- Deterministic seed: 3 white-label colleges (Modern Dark, Classic Academic, Minimalist Light),
-- 20,600+ total student records (10,050+ in Aether Tech & 10,050+ in St. Aurelius),
-- local Supabase Auth dev accounts, courses, enrollments, attendance, grades, timetable,
-- fees, notices, important contacts, campus map pins, and audit logs.

DO $$
DECLARE
  v_aether_id UUID := '11111111-1111-4111-8111-111111111111';
  v_aurelius_id UUID := '22222222-2222-4222-8222-222222222222';
  v_nordic_id UUID := '33333333-3333-4333-8333-333333333333';

  v_super_uid UUID := 'aaaaaaaa-0000-4000-8000-000000000001';

  v_aether_admin_uid UUID := 'aaaaaaaa-1111-4111-8111-000000000001';
  v_aether_fac_uid   UUID := 'aaaaaaaa-1111-4111-8111-000000000002';
  v_aether_stu_uid   UUID := 'aaaaaaaa-1111-4111-8111-000000000003';

  v_aurelius_admin_uid UUID := 'aaaaaaaa-2222-4222-8222-000000000001';
  v_aurelius_fac_uid   UUID := 'aaaaaaaa-2222-4222-8222-000000000002';
  v_aurelius_stu_uid   UUID := 'aaaaaaaa-2222-4222-8222-000000000003';

  v_nordic_admin_uid UUID := 'aaaaaaaa-3333-4333-8333-000000000001';
  v_nordic_fac_uid   UUID := 'aaaaaaaa-3333-4333-8333-000000000002';
  v_nordic_stu_uid   UUID := 'aaaaaaaa-3333-4333-8333-000000000003';

  -- DEV-ONLY placeholder password: NEVER use or seed this script in production!
  v_pw_hash TEXT := crypt('DEV_ONLY_REPLACE_BEFORE_LOCAL_SEED', gen_salt('bf'));

  v_aether_c1 UUID := 'c1111111-1111-4111-8111-000000000001';
  v_aether_c2 UUID := 'c1111111-1111-4111-8111-000000000002';
  v_aether_c3 UUID := 'c1111111-1111-4111-8111-000000000003';

  v_aurelius_c1 UUID := 'c2222222-2222-4222-8222-000000000001';
  v_aurelius_c2 UUID := 'c2222222-2222-4222-8222-000000000002';

  v_nordic_c1 UUID := 'c3333333-3333-4333-8333-000000000001';

  v_aether_stu_row UUID;
  v_aurelius_stu_row UUID;
  v_nordic_stu_row UUID;
BEGIN
  -- 1. Seed Colleges
  INSERT INTO public.colleges (id, slug, name, short_name, tagline, status, theme_config)
  VALUES
    (
      v_aether_id,
      'aether-tech',
      'Aether Institute of Technology',
      'AETHER TECH',
      'Engineering Tomorrow at Hyperscale',
      'active',
      '{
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
      }'::jsonb
    ),
    (
      v_aurelius_id,
      'st-aurelius',
      'St. Aurelius Liberal Arts College',
      'ST. AURELIUS',
      'Veritas, Disciplina, et Humanitas — Est. 1894',
      'active',
      '{
        "layout_preset": "classic_academic",
        "font_pairing": "merriweather_source",
        "palette": {
          "primary": "#7f1d1d",
          "secondary": "#b45309",
          "accent": "#1e3a8a",
          "background": "#faf7f0",
          "surface": "#ffffff",
          "surfaceMuted": "#f3ede0",
          "text": "#1c1917",
          "textMuted": "#57534e",
          "border": "#e5dcc8"
        }
      }'::jsonb
    ),
    (
      v_nordic_id,
      'nordic-design',
      'Nordic Design & Systems University',
      'NORDIC U',
      'Clarity Through Form, Data & Sustainable Craft',
      'active',
      '{
        "layout_preset": "minimalist_light",
        "font_pairing": "dm_sans_inter",
        "palette": {
          "primary": "#2563eb",
          "secondary": "#0d9488",
          "accent": "#0284c7",
          "background": "#f8fafc",
          "surface": "#ffffff",
          "surfaceMuted": "#f1f5f9",
          "text": "#0f172a",
          "textMuted": "#64748b",
          "border": "#e2e8f0"
        }
      }'::jsonb
    )
  ON CONFLICT (id) DO NOTHING;

  -- 2. Seed Auth Users + Profiles (DEV-ONLY placeholder password — NEVER run on production)
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  )
  VALUES
    (v_super_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'superadmin@campusos.dev', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',NULL,'role','super_admin'), jsonb_build_object('full_name','Aria Vance (Platform Ops)'), now(), now(), '', '', '', ''),
    (v_aether_admin_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@aether.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_aether_id,'role','college_admin'), jsonb_build_object('full_name','Dr. Marcus Chen'), now(), now(), '', '', '', ''),
    (v_aether_fac_uid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'faculty@aether.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_aether_id,'role','faculty'), jsonb_build_object('full_name','Prof. Elena Rostova'), now(), now(), '', '', '', ''),
    (v_aether_stu_uid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'student@aether.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_aether_id,'role','student'), jsonb_build_object('full_name','Rohan Mehta'), now(), now(), '', '', '', ''),
    (v_aurelius_admin_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@aurelius.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_aurelius_id,'role','college_admin'), jsonb_build_object('full_name','Dean Eleanor Whitmore'), now(), now(), '', '', '', ''),
    (v_aurelius_fac_uid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'faculty@aurelius.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_aurelius_id,'role','faculty'), jsonb_build_object('full_name','Prof. Julian Sterling'), now(), now(), '', '', '', ''),
    (v_aurelius_stu_uid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'student@aurelius.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_aurelius_id,'role','student'), jsonb_build_object('full_name','Clara Montgomery'), now(), now(), '', '', '', ''),
    (v_nordic_admin_uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@nordic.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_nordic_id,'role','college_admin'), jsonb_build_object('full_name','Freja Lindqvist'), now(), now(), '', '', '', ''),
    (v_nordic_fac_uid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'faculty@nordic.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_nordic_id,'role','faculty'), jsonb_build_object('full_name','Prof. Henrik Solberg'), now(), now(), '', '', '', ''),
    (v_nordic_stu_uid,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'student@nordic.edu', v_pw_hash, now(), jsonb_build_object('provider','email','providers',ARRAY['email'],'college_id',v_nordic_id,'role','student'), jsonb_build_object('full_name','Soren Lindholm'), now(), now(), '', '', '', '')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  SELECT gen_random_uuid(), u.id, jsonb_build_object('sub', u.id::text, 'email', u.email), 'email', u.id::text, now(), now(), now()
  FROM auth.users u
  WHERE u.id IN (
    v_super_uid,
    v_aether_admin_uid, v_aether_fac_uid, v_aether_stu_uid,
    v_aurelius_admin_uid, v_aurelius_fac_uid, v_aurelius_stu_uid,
    v_nordic_admin_uid, v_nordic_fac_uid, v_nordic_stu_uid
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO public.profiles (id, college_id, role, full_name, email, department)
  VALUES
    (v_super_uid, NULL, 'super_admin', 'Aria Vance (Platform Ops)', 'superadmin@campusos.dev', 'Platform'),
    (v_aether_admin_uid, v_aether_id, 'college_admin', 'Dr. Marcus Chen', 'admin@aether.edu', 'Administration'),
    (v_aether_fac_uid,   v_aether_id, 'faculty', 'Prof. Elena Rostova', 'faculty@aether.edu', 'Computer Science'),
    (v_aether_stu_uid,   v_aether_id, 'student', 'Rohan Mehta', 'student@aether.edu', 'Computer Science'),
    (v_aurelius_admin_uid, v_aurelius_id, 'college_admin', 'Dean Eleanor Whitmore', 'admin@aurelius.edu', 'Administration'),
    (v_aurelius_fac_uid,   v_aurelius_id, 'faculty', 'Prof. Julian Sterling', 'faculty@aurelius.edu', 'Classical Studies'),
    (v_aurelius_stu_uid,   v_aurelius_id, 'student', 'Clara Montgomery', 'student@aurelius.edu', 'Philosophy & Ethics'),
    (v_nordic_admin_uid, v_nordic_id, 'college_admin', 'Freja Lindqvist', 'admin@nordic.edu', 'Administration'),
    (v_nordic_fac_uid,   v_nordic_id, 'faculty', 'Prof. Henrik Solberg', 'faculty@nordic.edu', 'Industrial Design'),
    (v_nordic_stu_uid,   v_nordic_id, 'student', 'Soren Lindholm', 'student@nordic.edu', 'Industrial Design')
  ON CONFLICT (id) DO NOTHING;

  -- 3. Primary login-linked demo students
  INSERT INTO public.students (college_id, user_id, roll_number, full_name, email, branch, enrollment_year, semester, cgpa, attendance_pct, fee_status, status, phone, guardian_name)
  VALUES
    (v_aether_id, v_aether_stu_uid, 'AIT-2026-00001', 'Rohan Mehta', 'student@aether.edu', 'Computer Science', 2024, 5, 3.88, 92.50, 'partial', 'active', '+1-415-555-0142', 'Vikram Mehta'),
    (v_aurelius_id, v_aurelius_stu_uid, 'SAL-2026-00001', 'Clara Montgomery', 'student@aurelius.edu', 'Philosophy & Ethics', 2024, 5, 3.92, 95.00, 'pending', 'active', '+1-617-555-0188', 'Arthur Montgomery'),
    (v_nordic_id, v_nordic_stu_uid, 'NDU-2026-00001', 'Soren Lindholm', 'student@nordic.edu', 'Industrial Design', 2025, 3, 3.79, 89.00, 'paid', 'active', '+46-70-555-0120', 'Astrid Lindholm')
  ON CONFLICT (college_id, roll_number) DO NOTHING;

  SELECT id INTO v_aether_stu_row FROM public.students WHERE college_id = v_aether_id AND roll_number = 'AIT-2026-00001';
  SELECT id INTO v_aurelius_stu_row FROM public.students WHERE college_id = v_aurelius_id AND roll_number = 'SAL-2026-00001';
  SELECT id INTO v_nordic_stu_row FROM public.students WHERE college_id = v_nordic_id AND roll_number = 'NDU-2026-00001';

  -- 4. Seed 10,050 students for Aether Tech
  INSERT INTO public.students (college_id, roll_number, full_name, email, branch, enrollment_year, semester, cgpa, attendance_pct, fee_status, status, phone)
  SELECT
    v_aether_id,
    'AIT-' || (2022 + (g % 5)) || '-' || lpad((g + 10)::text, 5, '0'),
    (ARRAY['Aarav','Liam','Maya','Zara','Noah','Priya','Ethan','Chloe','Lucas','Ananya','Mateo','Sofia','Kiran','Hannah','Dev','Nadia','Arjun','Elena','Caleb','Tessa'])[1 + (g % 20)]
      || ' ' ||
    (ARRAY['Sharma','Patel','Kim','O''Connor','Alvarez','Nguyen','Kowalski','Mensah','Sato','Bennett','Singh','Haddad','Rossi','Muller','Park','Torres','Das','Wright','Ibrahim','Zhao'])[1 + ((g / 20) % 20)]
      || ' #' || g,
    'stu.ait.' || g || '@aether.edu',
    (ARRAY['Computer Science','Artificial Intelligence','Robotics','Electrical Engineering','Cybersecurity','Data Science'])[1 + (g % 6)],
    2022 + (g % 5),
    1 + (g % 8),
    ROUND((2.20 + ((g % 180) / 100.0))::numeric, 2),
    ROUND((62.00 + ((g % 3800) / 100.0))::numeric, 2),
    CASE WHEN g % 7 = 0 THEN 'overdue' WHEN g % 5 = 0 THEN 'pending' WHEN g % 4 = 0 THEN 'partial' ELSE 'paid' END,
    CASE WHEN g % 37 = 0 THEN 'probation' WHEN g % 41 = 0 THEN 'leave' WHEN g % 19 = 0 THEN 'graduated' ELSE 'active' END,
    '+1-415-550-' || lpad((g % 10000)::text, 4, '0')
  FROM generate_series(1, 10050) AS g
  ON CONFLICT (college_id, roll_number) DO NOTHING;

  -- 5. Seed 10,050 students for St. Aurelius
  INSERT INTO public.students (college_id, roll_number, full_name, email, branch, enrollment_year, semester, cgpa, attendance_pct, fee_status, status, phone)
  SELECT
    v_aurelius_id,
    'SAL-' || (2022 + (g % 5)) || '-' || lpad((g + 10)::text, 5, '0'),
    (ARRAY['Julian','Beatrice','Oliver','Grace','Theodore','Clara','Sebastian','Evangeline','Henry','Amara','Nathaniel','Lydia','Edward','Camille','Simon','Margot','Victor','Helena','Arthur','Iris'])[1 + (g % 20)]
      || ' ' ||
    (ARRAY['Ashford','Whitmore','Sterling','Beaumont','Hawthorne','Sinclair','Kensington','Delacroix','Mercer','Thornton','Vane','Aldridge','Lockwood','Pemberton','Cromwell','Lancaster','Beresford','Chambers','Fletcher','Houghton'])[1 + ((g / 20) % 20)]
      || ' #' || g,
    'stu.sal.' || g || '@aurelius.edu',
    (ARRAY['Classical Studies','Philosophy & Ethics','Literature','History','Fine Arts','Economics'])[1 + (g % 6)],
    2022 + (g % 5),
    1 + (g % 8),
    ROUND((2.35 + ((g % 165) / 100.0))::numeric, 2),
    ROUND((65.00 + ((g % 3500) / 100.0))::numeric, 2),
    CASE WHEN g % 9 = 0 THEN 'overdue' WHEN g % 6 = 0 THEN 'pending' WHEN g % 4 = 0 THEN 'partial' ELSE 'paid' END,
    CASE WHEN g % 43 = 0 THEN 'probation' WHEN g % 47 = 0 THEN 'leave' WHEN g % 23 = 0 THEN 'graduated' ELSE 'active' END,
    '+1-617-550-' || lpad((g % 10000)::text, 4, '0')
  FROM generate_series(1, 10050) AS g
  ON CONFLICT (college_id, roll_number) DO NOTHING;

  -- 6. Seed 500 students for Nordic Design
  INSERT INTO public.students (college_id, roll_number, full_name, email, branch, enrollment_year, semester, cgpa, attendance_pct, fee_status, status, phone)
  SELECT
    v_nordic_id,
    'NDU-' || (2023 + (g % 4)) || '-' || lpad((g + 10)::text, 5, '0'),
    (ARRAY['Freja','Soren','Astrid','Mikkel','Ingrid','Lukas','Nora','Axel','Maja','Elias'])[1 + (g % 10)]
      || ' ' ||
    (ARRAY['Lindholm','Solberg','Bergstrom','Nystrom','Halvorsen','Dahl','Holm','Krog','Vestergaard','Eklund'])[1 + ((g / 10) % 10)]
      || ' #' || g,
    'stu.ndu.' || g || '@nordic.edu',
    (ARRAY['Industrial Design','Human-Computer Interaction','Sustainable Architecture','Systems Engineering'])[1 + (g % 4)],
    2023 + (g % 4),
    1 + (g % 6),
    ROUND((2.70 + ((g % 130) / 100.0))::numeric, 2),
    ROUND((70.00 + ((g % 3000) / 100.0))::numeric, 2),
    CASE WHEN g % 8 = 0 THEN 'pending' ELSE 'paid' END,
    'active',
    '+46-70-550-' || lpad((g % 10000)::text, 4, '0')
  FROM generate_series(1, 500) AS g
  ON CONFLICT (college_id, roll_number) DO NOTHING;

  -- 7. Courses
  INSERT INTO public.courses (id, college_id, code, title, branch, credits, semester, faculty_id, room, description)
  VALUES
    (v_aether_c1, v_aether_id, 'CS-401', 'Distributed Systems & Cloud Security', 'Computer Science', 4, 5, v_aether_fac_uid, 'Turing Hall 302', 'Consensus protocols, multi-tenant isolation, and fault-tolerant systems.'),
    (v_aether_c2, v_aether_id, 'AI-310', 'Neural Architectures & Applied ML', 'Artificial Intelligence', 4, 5, v_aether_fac_uid, 'Quantum Lab 104', 'Transformers, representation learning, and scalable inference.'),
    (v_aether_c3, v_aether_id, 'SEC-220', 'Cryptography & Zero-Trust Engineering', 'Cybersecurity', 3, 4, v_aether_fac_uid, 'Cyber Wing 201', 'Applied cryptography, RLS design, and threat modeling.'),
    (v_aurelius_c1, v_aurelius_id, 'PHL-305', 'Ethics in Civic & Digital Society', 'Philosophy & Ethics', 3, 5, v_aurelius_fac_uid, 'Athenaeum Hall 12', 'Classical virtue ethics applied to modern governance and technology.'),
    (v_aurelius_c2, v_aurelius_id, 'CLS-210', 'Mediterranean Rhetoric & History', 'Classical Studies', 3, 3, v_aurelius_fac_uid, 'Old Library 204', 'Primary text seminars in classical political philosophy.'),
    (v_nordic_c1, v_nordic_id, 'DES-301', 'Minimalist Interface & Spatial Systems', 'Industrial Design', 4, 3, v_nordic_fac_uid, 'Studio North 4B', 'Typography systems, design tokens, and human-centered ergonomics.')
  ON CONFLICT (id) DO NOTHING;

  -- 8. Enrollments
  INSERT INTO public.enrollments (college_id, course_id, student_id)
  SELECT v_aether_id, v_aether_c1, s.id FROM public.students s WHERE s.college_id = v_aether_id ORDER BY s.created_at, s.id LIMIT 25
  ON CONFLICT DO NOTHING;

  INSERT INTO public.enrollments (college_id, course_id, student_id)
  SELECT v_aether_id, v_aether_c2, s.id FROM public.students s WHERE s.college_id = v_aether_id ORDER BY s.created_at, s.id LIMIT 20
  ON CONFLICT DO NOTHING;

  INSERT INTO public.enrollments (college_id, course_id, student_id)
  VALUES
    (v_aether_id, v_aether_c1, v_aether_stu_row),
    (v_aether_id, v_aether_c2, v_aether_stu_row),
    (v_aether_id, v_aether_c3, v_aether_stu_row),
    (v_aurelius_id, v_aurelius_c1, v_aurelius_stu_row),
    (v_aurelius_id, v_aurelius_c2, v_aurelius_stu_row),
    (v_nordic_id, v_nordic_c1, v_nordic_stu_row)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.enrollments (college_id, course_id, student_id)
  SELECT v_aurelius_id, v_aurelius_c1, s.id FROM public.students s WHERE s.college_id = v_aurelius_id ORDER BY s.created_at, s.id LIMIT 20
  ON CONFLICT DO NOTHING;

  INSERT INTO public.enrollments (college_id, course_id, student_id)
  SELECT v_nordic_id, v_nordic_c1, s.id FROM public.students s WHERE s.college_id = v_nordic_id ORDER BY s.created_at, s.id LIMIT 20
  ON CONFLICT DO NOTHING;

  -- 9. Attendance Logs & Grades for demo students
  INSERT INTO public.attendance_logs (college_id, course_id, student_id, session_date, status, marked_by)
  VALUES
    (v_aether_id, v_aether_c1, v_aether_stu_row, CURRENT_DATE - 6, 'present', v_aether_fac_uid),
    (v_aether_id, v_aether_c1, v_aether_stu_row, CURRENT_DATE - 4, 'present', v_aether_fac_uid),
    (v_aether_id, v_aether_c1, v_aether_stu_row, CURRENT_DATE - 2, 'late', v_aether_fac_uid),
    (v_aether_id, v_aether_c2, v_aether_stu_row, CURRENT_DATE - 5, 'present', v_aether_fac_uid),
    (v_aether_id, v_aether_c2, v_aether_stu_row, CURRENT_DATE - 1, 'present', v_aether_fac_uid),
    (v_aurelius_id, v_aurelius_c1, v_aurelius_stu_row, CURRENT_DATE - 3, 'present', v_aurelius_fac_uid),
    (v_aurelius_id, v_aurelius_c1, v_aurelius_stu_row, CURRENT_DATE - 1, 'present', v_aurelius_fac_uid),
    (v_nordic_id, v_nordic_c1, v_nordic_stu_row, CURRENT_DATE - 2, 'present', v_nordic_fac_uid)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.grades (college_id, course_id, student_id, assessment_title, score, max_score, letter_grade, grade_points, graded_by)
  VALUES
    (v_aether_id, v_aether_c1, v_aether_stu_row, 'Midterm Architecture Exam', 94.00, 100, 'A', 4.00, v_aether_fac_uid),
    (v_aether_id, v_aether_c2, v_aether_stu_row, 'Transformer Lab Project', 89.50, 100, 'A-', 3.70, v_aether_fac_uid),
    (v_aurelius_id, v_aurelius_c1, v_aurelius_stu_row, 'Aristotelian Ethics Essay', 95.00, 100, 'A+', 4.00, v_aurelius_fac_uid),
    (v_nordic_id, v_nordic_c1, v_nordic_stu_row, 'Design Systems Studio Critique', 91.00, 100, 'A', 4.00, v_nordic_fac_uid)
  ON CONFLICT DO NOTHING;

  -- 10. Timetable Slots
  INSERT INTO public.timetable_slots (college_id, course_id, day_of_week, start_time, end_time, room, slot_type)
  VALUES
    (v_aether_id, v_aether_c1, 1, '09:00', '10:30', 'Turing Hall 302', 'lecture'),
    (v_aether_id, v_aether_c2, 2, '11:00', '12:30', 'Quantum Lab 104', 'lab'),
    (v_aether_id, v_aether_c3, 3, '14:00', '15:30', 'Cyber Wing 201', 'lecture'),
    (v_aether_id, v_aether_c1, 4, '09:00', '10:30', 'Turing Hall 302', 'seminar'),
    (v_aurelius_id, v_aurelius_c1, 1, '10:00', '11:30', 'Athenaeum Hall 12', 'seminar'),
    (v_aurelius_id, v_aurelius_c2, 3, '13:00', '14:30', 'Old Library 204', 'lecture'),
    (v_nordic_id, v_nordic_c1, 2, '09:30', '12:00', 'Studio North 4B', 'lab')
  ON CONFLICT DO NOTHING;

  -- 11. Fee Invoices
  INSERT INTO public.fee_invoices (college_id, student_id, title, term, amount_cents, paid_cents, due_date, status, paid_at)
  VALUES
    (v_aether_id, v_aether_stu_row, 'Fall Tuition & Lab Access', 'Fall 2026', 650000, 650000, CURRENT_DATE - 15, 'paid', now() - interval '20 days'),
    (v_aether_id, v_aether_stu_row, 'Robotics & Cloud Compute Fee', 'Spring 2027', 125000, 50000, CURRENT_DATE + 20, 'partial', NULL),
    (v_aurelius_id, v_aurelius_stu_row, 'Michaelmas Term Tuition', 'Fall 2026', 580000, 580000, CURRENT_DATE - 10, 'paid', now() - interval '12 days'),
    (v_aurelius_id, v_aurelius_stu_row, 'Rare Manuscript Archive Fee', 'Fall 2026', 35000, 0, CURRENT_DATE + 14, 'pending', NULL),
    (v_nordic_id, v_nordic_stu_row, 'Studio Fabrication Materials', 'Autumn 2026', 45000, 45000, CURRENT_DATE - 5, 'paid', now() - interval '7 days')
  ON CONFLICT DO NOTHING;

  -- 12. Notices
  INSERT INTO public.notices (college_id, kind, title, body, category, event_date, location, is_pinned, created_by, author_name)
  VALUES
    (v_aether_id, 'notice', 'End-Semester Exam Hall Tickets Released', 'Verify your photo ID and course registration before Friday 17:00. Hall tickets are mandatory at Turing Hall.', 'Examinations', now() + interval '5 days', 'Examination Cell', true, v_aether_admin_uid, 'Dr. Marcus Chen'),
    (v_aether_id, 'event', 'AetherHack 2026: 36-Hour AI & Systems Buildathon', 'Join 450 engineers across CS, Robotics, and Cybersecurity in Main Innovation Arena. Mentorship from alumni founders.', 'Hackathon', now() + interval '9 days', 'Innovation Arena', true, v_aether_fac_uid, 'Prof. Elena Rostova'),
    (v_aether_id, 'announcement', 'Quantum Compute Cluster Maintenance Window', 'Scheduled firmware upgrade on Saturday 01:00–04:00 UTC. Save active checkpoints prior to the window.', 'Infrastructure', NULL, 'Quantum Lab', false, v_aether_admin_uid, 'Dr. Marcus Chen'),
    (v_aether_id, 'important_info', '24/7 Campus Shuttle & SafeWalk Protocol', 'Night shuttles depart Turing Gate every 15 minutes from 20:00 to 02:00. Tap student ID on boarding.', 'Transit & Safety', NULL, 'All Gates', false, v_aether_admin_uid, 'Campus Safety'),

    (v_aurelius_id, 'notice', 'Convocation & Honors Thesis Submission Deadline', 'Final bound and digital copies of Senior Honors Theses must be deposited with the Dean of Faculty.', 'Academic Calendar', now() + interval '12 days', 'Athenaeum Hall', true, v_aurelius_admin_uid, 'Dean Eleanor Whitmore'),
    (v_aurelius_id, 'event', 'Annual Aurelius Symposium on Civic Ethics', 'Keynote lecture followed by faculty-student roundtable in the Great Cloister.', 'Symposium', now() + interval '6 days', 'Great Cloister', true, v_aurelius_fac_uid, 'Prof. Julian Sterling'),
    (v_aurelius_id, 'important_info', 'Bodleian-Partner Archive Reading Room Hours', 'Extended quiet study hours 07:00–23:30 during Michaelmas examination period.', 'Library', NULL, 'Old Library', false, v_aurelius_admin_uid, 'College Registrar'),

    (v_nordic_id, 'event', 'Nordic Spatial Systems Winter Exhibition', 'Student prototypes and interactive installations open to industry partners.', 'Exhibition', now() + interval '8 days', 'Studio North Atrium', true, v_nordic_admin_uid, 'Freja Lindqvist'),
    (v_nordic_id, 'notice', 'Laser Cutter & Woodshop Safety Certification', 'Mandatory 45-minute safety induction required before booking Studio 4B equipment.', 'Workshop', now() + interval '3 days', 'Fabrication Lab', true, v_nordic_fac_uid, 'Prof. Henrik Solberg')
  ON CONFLICT DO NOTHING;

  -- 13. Important Campus Contacts
  INSERT INTO public.important_contacts (college_id, label, department_or_role, phone, email, office_location, hours, is_emergency, sort_order)
  VALUES
    (v_aether_id, 'Campus Security & Medical Dispatch', '24/7 Emergency Response', '+1-415-555-0911', 'security@aether.edu', 'Gate 1 Security Pavilion', '24 Hours', true, 1),
    (v_aether_id, 'Office of the Registrar', 'Transcripts & Enrollment', '+1-415-555-0110', 'registrar@aether.edu', 'Admin Block A-102', 'Mon–Fri 08:30–17:00', false, 2),
    (v_aether_id, 'IT & SSO Helpdesk', 'Campus Network & Accounts', '+1-415-555-0155', 'helpdesk@aether.edu', 'Turing Hall Lower Level', 'Mon–Sat 08:00–20:00', false, 3),

    (v_aurelius_id, 'College Proctor & Emergency Line', '24/7 Campus Safety', '+1-617-555-0911', 'proctor@aurelius.edu', 'Porter''s Lodge', '24 Hours', true, 1),
    (v_aurelius_id, 'Dean''s Academic Office', 'Advising & Petitions', '+1-617-555-0122', 'dean@aurelius.edu', 'Founders Hall 101', 'Mon–Fri 09:00–17:00', false, 2),

    (v_nordic_id, 'Campus Safety & First Aid', 'Emergency Desk', '+46-8-555-0911', 'safety@nordic.edu', 'Main Reception', '24 Hours', true, 1)
  ON CONFLICT DO NOTHING;

  -- 14. Interactive Campus Map Pins
  INSERT INTO public.campus_map_pins (college_id, name, building_code, category, x_percent, y_percent, description, hours, departments)
  VALUES
    (v_aether_id, 'Turing Hall (CS & AI)', 'TH-01', 'academic', 28.50, 34.00, 'Primary computer science lecture halls, seminar pods, and GPU cluster.', '07:00 - 23:00', 'Computer Science, AI'),
    (v_aether_id, 'Quantum & Robotics Labs', 'QRL-02', 'lab', 58.00, 26.00, 'Cleanroom fabrication, autonomous robotics arena, and hardware testbeds.', '08:00 - 22:00', 'Robotics, Electrical Eng'),
    (v_aether_id, 'Central Innovation Library', 'LIB-03', 'admin', 46.00, 54.00, '24/7 collaborative study commons, registrar desk, and media studio.', '24 Hours', 'Administration, Library'),
    (v_aether_id, 'North Residences (Hostels)', 'RES-N', 'hostel', 18.00, 72.00, 'Undergraduate residence halls with dining commons and study lounges.', '24 Hours', 'Student Housing'),
    (v_aether_id, 'Nebula Commons Cafeteria', 'CAF-01', 'cafeteria', 64.00, 62.00, 'Multi-cuisine dining hall, espresso bar, and outdoor terrace.', '07:00 - 22:30', 'Dining Services'),
    (v_aether_id, 'Aether Medical & Wellness', 'MED-01', 'medical', 80.00, 40.00, 'Primary clinic, counseling center, and 24/7 emergency triage.', '24 Hours', 'Health Services'),

    (v_aurelius_id, 'Athenaeum Hall', 'ATH-01', 'academic', 42.00, 32.00, 'Historic neo-gothic lecture hall and philosophy seminar rooms.', '07:30 - 21:00', 'Philosophy, Classics'),
    (v_aurelius_id, 'Old Bodleian Archive Library', 'LIB-01', 'admin', 26.00, 48.00, 'Rare manuscripts vault, silent reading gallery, and Dean''s office.', '07:00 - 23:30', 'Registrar, Library'),
    (v_aurelius_id, 'Great Cloister Auditorium', 'AUD-01', 'auditorium', 62.00, 46.00, 'Convocation chamber, chamber music recitals, and guest lectures.', '08:00 - 22:00', 'Events & Arts'),
    (v_aurelius_id, 'Founders Refectory', 'REF-01', 'cafeteria', 52.00, 72.00, 'Traditional collegiate dining hall and faculty common room.', '07:30 - 20:30', 'Dining'),

    (v_nordic_id, 'Studio North Fabrication Lab', 'SN-04', 'lab', 36.00, 40.00, '3D printing, CNC milling, laser cutters, and ergonomic studio.', '08:00 - 22:00', 'Industrial Design'),
    (v_nordic_id, 'Fjord Atrium & Commons', 'FA-01', 'auditorium', 60.00, 52.00, 'Daylit exhibition atrium, cafe, and student exhibition space.', '07:30 - 21:00', 'Exhibitions, Cafe')
  ON CONFLICT DO NOTHING;

  -- 15. Initial Audit Logs
  INSERT INTO public.audit_logs (college_id, actor_user_id, actor_email, actor_role, action, target_type, severity, metadata)
  VALUES
    (v_aether_id, v_aether_admin_uid, 'admin@aether.edu', 'college_admin', 'CSV_BULK_IMPORT', 'students', 'info', '{"inserted_rows": 10050, "source": "registrar_fall_2026.csv"}'::jsonb),
    (v_aether_id, v_aether_admin_uid, 'admin@aether.edu', 'college_admin', 'BRAND_UPDATED', 'college', 'info', '{"layout_preset": "modern_dark", "font_pairing": "jakarta_mono"}'::jsonb),
    (v_aurelius_id, v_aurelius_admin_uid, 'admin@aurelius.edu', 'college_admin', 'CSV_BULK_IMPORT', 'students', 'info', '{"inserted_rows": 10050, "source": "michaelmas_matriculation.csv"}'::jsonb),
    (NULL, v_super_uid, 'superadmin@campusos.dev', 'super_admin', 'PLATFORM_INITIALIZED', 'system', 'info', '{"colleges_seeded": 3, "rls_enforced": true}'::jsonb)
  ON CONFLICT DO NOTHING;
END $$;
