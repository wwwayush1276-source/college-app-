-- ============================================================================
-- CampusOS Maintenance: Retire Old Public Demo Accounts
-- ============================================================================
-- IMPORTANT: Do NOT run the DELETE section until you have run Section (a)
-- PREVIEW and verified every returned row!
-- ============================================================================

-- ----------------------------------------------------------------------------
-- a) PREVIEW: Inspect all matching demo accounts (run this SELECT first)
-- ----------------------------------------------------------------------------
SELECT
  u.id AS auth_user_id,
  u.email,
  COALESCE(p.role, u.raw_app_meta_data ->> 'role') AS role,
  COALESCE(c.slug, 'platform') AS college_slug,
  COALESCE(c.name, 'Platform Super Admin') AS college_name,
  u.created_at,
  u.last_sign_in_at
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
LEFT JOIN public.colleges c ON c.id = p.college_id
WHERE lower(u.email) IN (
  'superadmin@campusos.dev',
  'admin@aether.edu',
  'faculty@aether.edu',
  'student@aether.edu',
  'admin@aurelius.edu',
  'faculty@aurelius.edu',
  'student@aurelius.edu',
  'admin@nordic.edu',
  'faculty@nordic.edu',
  'student@nordic.edu'
)
ORDER BY role, u.email;


-- ----------------------------------------------------------------------------
-- b) DELETE: Non-privileged demo users only (faculty & students)
--    Run ONLY after inspecting the Section (a) PREVIEW output above!
-- ----------------------------------------------------------------------------
BEGIN;

DELETE FROM auth.users
WHERE lower(email) IN (
  'faculty@aether.edu',
  'student@aether.edu',
  'faculty@aurelius.edu',
  'student@aurelius.edu',
  'faculty@nordic.edu',
  'student@nordic.edu'
);

-- Optional: remove the orphaned demo student rows in public.students whose
-- auth account was just deleted (user_id is now NULL via ON DELETE SET NULL).
-- Uncomment the block below if you also want their directory records removed:
/*
DELETE FROM public.students
WHERE user_id IS NULL
  AND lower(email) IN (
    'student@aether.edu',
    'student@aurelius.edu',
    'student@nordic.edu'
  );
*/

COMMIT;


-- ----------------------------------------------------------------------------
-- c) PRIVILEGED ACCOUNTS — DO NOT DELETE
-- ----------------------------------------------------------------------------
-- reset these passwords in Supabase dashboard > Authentication > Users
--
-- Deleting the super_admin (or active college admins) here would lock you out
-- of the platform or orphan institution administration. Instead, rotate their
-- passwords manually (or retire unused demo college admins via Super Admin UI):
--   - superadmin@campusos.dev   (super_admin — Platform Ops; DO NOT DELETE)
--   - admin@aether.edu          (college_admin — aether-tech)
--   - admin@aurelius.edu        (college_admin — st-aurelius)
--   - admin@nordic.edu          (college_admin — nordic-design)
