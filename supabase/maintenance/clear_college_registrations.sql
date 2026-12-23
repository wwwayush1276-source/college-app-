-- ============================================================================
-- CampusOS Maintenance: Delete All College Registrations (Keep Super Admin Only)
-- ============================================================================
-- IMPORTANT:
--   1. Run Section (a) PREVIEW first in Supabase Dashboard -> SQL Editor to
--      verify which super_admin account(s) will be KEPT and which colleges /
--      requests / users will be DELETED.
--   2. Then run Section (b) inside its transaction.
--   3. Finally run Section (c) VERIFY to confirm only the Super Admin remains.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- a) PREVIEW: Inspect what will be KEPT vs DELETED (safe read-only query)
-- ----------------------------------------------------------------------------
SELECT 'KEEP (super_admin)' AS action, u.id::text AS id, u.email, COALESCE(p.role, u.raw_app_meta_data ->> 'role') AS detail
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.role = 'super_admin'
   OR COALESCE(u.raw_app_meta_data ->> 'role', '') = 'super_admin'

UNION ALL

SELECT 'DELETE college_requests' AS action, r.id::text, r.requester_email, r.college_name || ' (/' || r.slug || ', ' || r.status || ')'
FROM public.college_requests r

UNION ALL

SELECT 'DELETE college' AS action, c.id::text, c.slug, c.name || ' (' || c.status || ')'
FROM public.colleges c

UNION ALL

SELECT 'DELETE auth user' AS action, u.id::text, u.email, COALESCE(p.role, u.raw_app_meta_data ->> 'role', 'unknown')
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE COALESCE(p.role, '') <> 'super_admin'
  AND COALESCE(u.raw_app_meta_data ->> 'role', '') <> 'super_admin'
ORDER BY action, email;


-- ----------------------------------------------------------------------------
-- b) DELETE ALL COLLEGE REGISTRATIONS & NON-SUPER-ADMIN USERS
--    Preserves every super_admin account so /platform-admin stays accessible!
-- ----------------------------------------------------------------------------
BEGIN;

-- Safety check: abort cleanly if no super_admin account exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE role = 'super_admin'
  ) THEN
    RAISE EXCEPTION 'Aborting: no super_admin profile found in public.profiles. Cannot proceed safely.';
  END IF;
END $$;

-- 1. Delete all college registration requests (pending, approved, rejected)
DELETE FROM public.college_requests;

-- 2. Delete all colleges (cascades to profiles where college_id IS NOT NULL,
--    students, courses, enrollments, attendance_logs, grades, timetable_slots,
--    fee_invoices, notices, important_contacts, campus_contents, campus_map_pins;
--    sets audit_logs.college_id = NULL)
DELETE FROM public.colleges;

-- 3. Delete all college_admin, faculty, and student Auth accounts so those emails
--    can be reused for fresh college registrations, while keeping super_admin intact
DELETE FROM auth.users
WHERE id NOT IN (
  SELECT id FROM public.profiles WHERE role = 'super_admin'
)
  AND COALESCE(raw_app_meta_data ->> 'role', '') <> 'super_admin';

-- Optional: uncomment the line below if you also want to clear old audit logs
-- DELETE FROM public.audit_logs;

COMMIT;


-- ----------------------------------------------------------------------------
-- c) VERIFY AFTER CLEANUP
-- ----------------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM public.colleges) AS remaining_colleges,
  (SELECT COUNT(*) FROM public.college_requests) AS remaining_requests,
  (SELECT COUNT(*) FROM public.students) AS remaining_students,
  (SELECT COUNT(*) FROM public.profiles) AS remaining_profiles,
  (SELECT COUNT(*) FROM auth.users) AS remaining_auth_users;
