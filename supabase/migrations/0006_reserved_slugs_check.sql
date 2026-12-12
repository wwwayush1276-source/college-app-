-- 0006_reserved_slugs_check.sql
-- Prevent platform route collisions by rejecting reserved slugs at the database level.

ALTER TABLE public.colleges
  DROP CONSTRAINT IF EXISTS chk_colleges_slug_not_reserved,
  ADD CONSTRAINT chk_colleges_slug_not_reserved CHECK (
    lower(slug) NOT IN (
      'admin',
      'student',
      'faculty',
      'c',
      'platform-admin',
      'login',
      'api',
      'assets',
      'dashboard'
    )
  );

ALTER TABLE public.college_requests
  DROP CONSTRAINT IF EXISTS chk_college_requests_slug_not_reserved,
  ADD CONSTRAINT chk_college_requests_slug_not_reserved CHECK (
    lower(slug) NOT IN (
      'admin',
      'student',
      'faculty',
      'c',
      'platform-admin',
      'login',
      'api',
      'assets',
      'dashboard'
    )
  );
