-- 0012_college_requests_pending_slug_idx.sql
-- Prevent duplicate pending onboarding requests from claiming the same college slug.

CREATE UNIQUE INDEX IF NOT EXISTS uq_college_requests_pending_slug
  ON public.college_requests (slug)
  WHERE status = 'pending';
