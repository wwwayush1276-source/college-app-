-- 0001_extensions_and_colleges.sql
-- Core extensions, shared trigger helpers, colleges table with theme_config + map JSONB,
-- escalation guard trigger, and public college_requests onboarding queue.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. COLLEGES (White-Label Institutions, theme_config & Campus Map JSONB)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.colleges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 48),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  short_name TEXT NOT NULL CHECK (char_length(trim(short_name)) BETWEEN 2 AND 24),
  tagline TEXT NOT NULL DEFAULT 'Unified Campus Operating System' CHECK (char_length(tagline) <= 180),
  logo_url TEXT,
  map_image_url TEXT,
  campus_center JSONB NOT NULL DEFAULT '{"lat": 26.7314, "lng": 83.4332, "zoom": 17}'::jsonb,
  map_markers JSONB NOT NULL DEFAULT '[]'::jsonb,
  map_zones JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  theme_config JSONB NOT NULL DEFAULT '{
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
  }'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_colleges_theme_config_keys CHECK (
    theme_config ?& ARRAY['layout_preset', 'font_pairing', 'palette']
    AND (theme_config ->> 'layout_preset') IN ('modern_dark', 'classic_academic', 'minimalist_light')
    AND (theme_config ->> 'font_pairing') IN ('jakarta_mono', 'merriweather_source', 'dm_sans_inter')
    AND (theme_config -> 'palette') ?& ARRAY['primary', 'secondary', 'accent', 'background', 'surface', 'surfaceMuted', 'text', 'textMuted', 'border']
  )
);

CREATE INDEX IF NOT EXISTS idx_colleges_slug ON public.colleges USING btree (slug);
CREATE INDEX IF NOT EXISTS idx_colleges_status ON public.colleges USING btree (status);

DROP TRIGGER IF EXISTS trg_colleges_updated_at ON public.colleges;
CREATE TRIGGER trg_colleges_updated_at
  BEFORE UPDATE ON public.colleges
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent college_admin from reactivating suspended colleges or altering slugs
CREATE OR REPLACE FUNCTION public.prevent_college_status_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.slug IS DISTINCT FROM OLD.slug)
     AND current_setting('role', true) <> 'service_role'
     AND COALESCE((SELECT auth.jwt()) -> 'app_metadata' ->> 'role', '') <> 'super_admin' THEN
    RAISE EXCEPTION 'Security violation: only platform super_admin can alter college status or slug';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_college_status_escalation ON public.colleges;
CREATE TRIGGER trg_prevent_college_status_escalation
  BEFORE UPDATE ON public.colleges
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_college_status_escalation();
