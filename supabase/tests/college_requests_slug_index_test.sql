-- supabase/tests/college_requests_slug_index_test.sql
-- Deterministic self-contained test for uq_college_requests_pending_slug.
-- Verifies that duplicate pending slugs are blocked while non-pending history rows are allowed.

BEGIN;

DO $$
DECLARE
  v_slug        TEXT := 'idx-test-' || substr(gen_random_uuid()::text, 1, 8);
  v_idx_exists  BOOLEAN;
  v_dup_blocked BOOLEAN := false;
BEGIN
  -- 1. Assert partial unique index exists on public.college_requests
  SELECT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'college_requests'
      AND indexname = 'uq_college_requests_pending_slug'
      AND indexdef ILIKE '%WHERE%status%pending%'
  )
  INTO v_idx_exists;

  IF NOT v_idx_exists THEN
    RAISE EXCEPTION 'Expected partial unique index uq_college_requests_pending_slug on public.college_requests';
  END IF;

  -- 2. Insert first pending request for v_slug
  INSERT INTO public.college_requests (
    college_name, slug, short_name, requester_name, requester_email, status
  )
  VALUES (
    'Index Test College A', v_slug, 'ITCA', 'Requester A', 'reqa@example.edu', 'pending'
  );

  -- 3. Second pending request with the same slug must raise unique_violation (23505)
  BEGIN
    INSERT INTO public.college_requests (
      college_name, slug, short_name, requester_name, requester_email, status
    )
    VALUES (
      'Index Test College B', v_slug, 'ITCB', 'Requester B', 'reqb@example.edu', 'pending'
    );
  EXCEPTION WHEN unique_violation THEN
    v_dup_blocked := true;
  END;

  IF NOT v_dup_blocked THEN
    RAISE EXCEPTION 'Expected unique_violation when inserting duplicate pending slug %', v_slug;
  END IF;

  -- 4. Rejected and approved historical rows with the same slug must still succeed
  INSERT INTO public.college_requests (
    college_name, slug, short_name, requester_name, requester_email, status
  )
  VALUES
    ('Index Test College C', v_slug, 'ITCC', 'Requester C', 'reqc@example.edu', 'rejected'),
    ('Index Test College D', v_slug, 'ITCD', 'Requester D', 'reqd@example.edu', 'approved');

  RAISE NOTICE 'college_requests partial unique index tests passed for slug %', v_slug;
END $$;

ROLLBACK;
