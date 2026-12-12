-- supabase/tests/attendance_projection_test.sql
-- Deterministic self-contained test for public.attendance_projection(UUID).
-- Runs inside a transaction and rolls back cleanly at the end.

BEGIN;

DO $$
DECLARE
  v_college_id UUID := gen_random_uuid();
  v_uid_1      UUID := gen_random_uuid();
  v_uid_2      UUID := gen_random_uuid();
  v_stu_1      UUID := gen_random_uuid();
  v_stu_2      UUID := gen_random_uuid();
  v_crs_1      UUID := gen_random_uuid();
  v_crs_2      UUID := gen_random_uuid();
  v_crs_3      UUID := gen_random_uuid();
  v_crs_4      UUID := gen_random_uuid();
  v_crs_5      UUID := gen_random_uuid();
  v_row        RECORD;
  v_other_cnt  INT;
BEGIN
  -- 1. Create test college with 10 full weeks (70 days) after CURRENT_DATE so each weekday occurs exactly 10 times
  INSERT INTO public.colleges (id, slug, name, short_name, status, term_start, term_end)
  VALUES (
    v_college_id,
    'proj-test-' || substr(v_college_id::text, 1, 8),
    'Projection Test University',
    'PTU',
    'active',
    CURRENT_DATE - 70,
    CURRENT_DATE + 70
  );

  -- 2. Create two auth users, profiles, and students
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  VALUES
    (
      v_uid_1,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'proj.stu1@test.edu',
      jsonb_build_object('college_id', v_college_id, 'role', 'student'),
      now(),
      now()
    ),
    (
      v_uid_2,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'proj.stu2@test.edu',
      jsonb_build_object('college_id', v_college_id, 'role', 'student'),
      now(),
      now()
    );

  INSERT INTO public.profiles (id, college_id, role, full_name, email)
  VALUES
    (v_uid_1, v_college_id, 'student', 'Test Student One', 'proj.stu1@test.edu'),
    (v_uid_2, v_college_id, 'student', 'Test Student Two', 'proj.stu2@test.edu');

  INSERT INTO public.students (id, college_id, user_id, roll_number, full_name, email, branch, semester)
  VALUES
    (v_stu_1, v_college_id, v_uid_1, 'PTU-001', 'Test Student One', 'proj.stu1@test.edu', 'CS', 5),
    (v_stu_2, v_college_id, v_uid_2, 'PTU-002', 'Test Student Two', 'proj.stu2@test.edu', 'CS', 5);

  -- 3. Create 5 test courses and enroll student 1 in all 5, student 2 in course 1
  INSERT INTO public.courses (id, college_id, code, title, branch, semester)
  VALUES
    (v_crs_1, v_college_id, 'T-101', 'Case 1: H=40 A=28 R=20', 'CS', 5),
    (v_crs_2, v_college_id, 'T-102', 'Case 2: H=40 A=34 R=20', 'CS', 5),
    (v_crs_3, v_college_id, 'T-103', 'Case 3: H=40 A=20 R=10', 'CS', 5),
    (v_crs_4, v_college_id, 'T-104', 'Case 4: H=0 A=0 R=0', 'CS', 5),
    (v_crs_5, v_college_id, 'T-105', 'Case 5: Cross Date Projection', 'CS', 5);

  INSERT INTO public.enrollments (college_id, course_id, student_id)
  VALUES
    (v_college_id, v_crs_1, v_stu_1),
    (v_college_id, v_crs_2, v_stu_1),
    (v_college_id, v_crs_3, v_stu_1),
    (v_college_id, v_crs_4, v_stu_1),
    (v_college_id, v_crs_5, v_stu_1),
    (v_college_id, v_crs_1, v_stu_2);

  -- 4. Timetable slots:
  -- Over 70 days (10 weeks), 2 slots/week => R=20; 1 slot/week => R=10; 0 slots => R=0
  INSERT INTO public.timetable_slots (college_id, course_id, day_of_week, start_time, end_time, room)
  VALUES
    (v_college_id, v_crs_1, 1, '09:00', '10:00', 'R1'),
    (v_college_id, v_crs_1, 3, '09:00', '10:00', 'R1'),
    (v_college_id, v_crs_2, 2, '10:00', '11:00', 'R2'),
    (v_college_id, v_crs_2, 4, '10:00', '11:00', 'R2'),
    (v_college_id, v_crs_3, 5, '11:00', '12:00', 'R3'),
    (v_college_id, v_crs_5, 1, '13:00', '14:00', 'R5'),
    (v_college_id, v_crs_5, 4, '13:00', '14:00', 'R5');

  -- 5. Attendance logs:
  -- Case 1 (T-101): H=40, A=28 (25 present + 3 late = 28, 12 absent, plus 2 excused excluded)
  INSERT INTO public.attendance_logs (college_id, course_id, student_id, session_date, status)
  SELECT
    v_college_id,
    v_crs_1,
    v_stu_1,
    CURRENT_DATE - g,
    CASE
      WHEN g <= 24 THEN 'present'
      WHEN g <= 27 THEN 'late'
      WHEN g <= 39 THEN 'absent'
      ELSE 'excused'
    END
  FROM generate_series(0, 41) AS g;

  -- Case 2 (T-102): H=40, A=34 (34 present, 6 absent)
  INSERT INTO public.attendance_logs (college_id, course_id, student_id, session_date, status)
  SELECT
    v_college_id,
    v_crs_2,
    v_stu_1,
    CURRENT_DATE - g,
    CASE WHEN g < 34 THEN 'present' ELSE 'absent' END
  FROM generate_series(0, 39) AS g;

  -- Case 3 (T-103): H=40, A=20 (20 present, 20 absent)
  INSERT INTO public.attendance_logs (college_id, course_id, student_id, session_date, status)
  SELECT
    v_college_id,
    v_crs_3,
    v_stu_1,
    CURRENT_DATE - g,
    CASE WHEN g < 20 THEN 'present' ELSE 'absent' END
  FROM generate_series(0, 39) AS g;

  -- Case 5 (T-105): H=40, A=32 (80%), recent 28 days: 12 classes with 4 present (33.3% rate), R=20 => crosses < 75%
  INSERT INTO public.attendance_logs (college_id, course_id, student_id, session_date, status)
  SELECT
    v_college_id,
    v_crs_5,
    v_stu_1,
    CURRENT_DATE - d,
    s
  FROM (
    SELECT g AS d, 'present'::text AS s FROM generate_series(0, 3) AS g    -- 4 recent present (within 28d)
    UNION ALL
    SELECT g AS d, 'absent'::text AS s FROM generate_series(4, 11) AS g    -- 8 recent absent (within 28d -> 4/12 = 33.3% rate)
    UNION ALL
    SELECT g AS d, 'present'::text AS s FROM generate_series(29, 56) AS g  -- 28 older present (> 28d ago -> total 32/40 = 80%)
  ) AS case5_rows;

  -- Student 2 also has 1 log so we verify RLS hides student 2 from student 1
  INSERT INTO public.attendance_logs (college_id, course_id, student_id, session_date, status)
  VALUES (v_college_id, v_crs_1, v_stu_2, CURRENT_DATE, 'present');

  -- 6. Impersonate Student 1 as an authenticated JWT caller so SECURITY INVOKER + RLS execute
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', v_uid_1::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', v_uid_1::text,
      'role', 'authenticated',
      'email', 'proj.stu1@test.edu',
      'app_metadata', json_build_object('college_id', v_college_id::text, 'role', 'student')
    )::text,
    true
  );

  -- Assert Case 1: (H=40, A=28, R=20) -> needed 17, can_miss 3, risk_level 'at_risk'
  SELECT * INTO v_row FROM public.attendance_projection() WHERE course_code = 'T-101';
  IF v_row.classes_held <> 40 OR v_row.classes_attended <> 28 OR v_row.classes_remaining <> 20
     OR v_row.classes_needed <> 17 OR v_row.can_miss <> 3 OR v_row.risk_level <> 'at_risk' THEN
    RAISE EXCEPTION 'Case 1 failed: %', row_to_json(v_row);
  END IF;

  -- Assert Case 2: (H=40, A=34, R=20) -> needed 11, can_miss 9, risk_level 'safe'
  SELECT * INTO v_row FROM public.attendance_projection() WHERE course_code = 'T-102';
  IF v_row.classes_held <> 40 OR v_row.classes_attended <> 34 OR v_row.classes_remaining <> 20
     OR v_row.classes_needed <> 11 OR v_row.can_miss <> 9 OR v_row.risk_level <> 'safe' THEN
    RAISE EXCEPTION 'Case 2 failed: %', row_to_json(v_row);
  END IF;

  -- Assert Case 3: (H=40, A=20, R=10) -> needed 18 > 10, cannot_recover
  SELECT * INTO v_row FROM public.attendance_projection() WHERE course_code = 'T-103';
  IF v_row.classes_held <> 40 OR v_row.classes_attended <> 20 OR v_row.classes_remaining <> 10
     OR v_row.classes_needed <> 18 OR v_row.can_miss <> -8 OR v_row.risk_level <> 'cannot_recover' THEN
    RAISE EXCEPTION 'Case 3 failed: %', row_to_json(v_row);
  END IF;

  -- Assert Case 4: (H=0, A=0, R=0) -> no division errors
  SELECT * INTO v_row FROM public.attendance_projection() WHERE course_code = 'T-104';
  IF v_row.classes_held <> 0 OR v_row.classes_attended <> 0 OR v_row.classes_remaining <> 0
     OR v_row.classes_needed <> 0 OR v_row.can_miss <> 0 OR v_row.current_pct <> 100.00
     OR v_row.projected_pct_at_current_rate <> 100.00 OR v_row.risk_level <> 'safe' THEN
    RAISE EXCEPTION 'Case 4 (H=0, R=0) failed: %', row_to_json(v_row);
  END IF;

  -- Assert Case 5: (H=40, A=32, recent 50%, R=20) -> projected_cross_date is non-null future date
  SELECT * INTO v_row FROM public.attendance_projection() WHERE course_code = 'T-105';
  IF v_row.projected_cross_date IS NULL OR v_row.projected_cross_date <= CURRENT_DATE THEN
    RAISE EXCEPTION 'Case 5 (cross date) failed: %', row_to_json(v_row);
  END IF;

  -- Assert RLS isolation: Student 1 calling with Student 2's id gets 0 rows
  SELECT COUNT(*) INTO v_other_cnt FROM public.attendance_projection(v_stu_2);
  IF v_other_cnt <> 0 THEN
    RAISE EXCEPTION 'RLS isolation failed: expected 0 rows for other student, got %', v_other_cnt;
  END IF;

  RESET ROLE;
  RAISE NOTICE 'ALL ATTENDANCE PROJECTION TESTS PASSED!';
END $$;

ROLLBACK;
