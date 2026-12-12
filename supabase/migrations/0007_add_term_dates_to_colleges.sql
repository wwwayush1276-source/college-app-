-- 0007_add_term_dates_to_colleges.sql
-- Add nullable semester boundary columns to public.colleges for attendance projection.

ALTER TABLE public.colleges
  ADD COLUMN IF NOT EXISTS term_start DATE,
  ADD COLUMN IF NOT EXISTS term_end DATE;
