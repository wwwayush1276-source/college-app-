-- 0001_extensions_and_tenants.sql
-- Core extensions, tenant table, branding schema validation, and public branding RPCs.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Layout presets and font pairings enforced at DB level
CREATE TYPE public.layout_preset AS ENUM (
  'modern_dark',
  'classic_academic',
  'minimalist_light'
);

CREATE TYPE public.font_pairing AS ENUM (
  'jakarta_mono',
  'merriweather_source',
  'dm_sans_inter'
);

CREATE TYPE public.tenant_status AS ENUM (
  'active',
  'suspended'
);

CREATE TYPE public.app_role AS ENUM (
  'student',
  'faculty',
  'college_admin',
  'super_admin'
);

CREATE TABLE public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 48),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  short_name TEXT NOT NULL CHECK (char_length(trim(short_name)) BETWEEN 2 AND 24),
  tagline TEXT NOT NULL DEFAULT 'Unified Campus Operating System' CHECK (char_length(tagline) <= 180),
  logo_url TEXT,
  map_image_url TEXT,
  layout_preset public.layout_preset NOT NULL DEFAULT 'modern_dark',
  font_pairing public.font_pairing NOT NULL DEFAULT 'jakarta_mono',
  palette JSONB NOT NULL DEFAULT '{
    "primary": "#6366f1",
    "secondary": "#10b981",
    "accent": "#38bdf8",
    "background": "#0b1120",
    "surface": "#111827",
    "surfaceMuted": "#1e293b",
    "text": "#f8fafc",
    "textMuted": "#94a3b8",
    "border": "#1e293b"
  }'::jsonb,
  status public.tenant_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tenants_palette_has_required_keys CHECK (
    palette ?& ARRAY['primary', 'secondary', 'accent', 'background', 'surface', 'surfaceMuted', 'text', 'textMuted', 'border']
  )
);

CREATE INDEX idx_tenants_slug ON public.tenants (slug);
CREATE INDEX idx_tenants_status ON public.tenants (status);

-- Trigger to keep updated_at current
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Public read-only RPC to fetch non-sensitive white-label branding before login
CREATE OR REPLACE FUNCTION public.get_tenant_branding(p_slug TEXT)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  short_name TEXT,
  tagline TEXT,
  logo_url TEXT,
  map_image_url TEXT,
  layout_preset public.layout_preset,
  font_pairing public.font_pairing,
  palette JSONB,
  status public.tenant_status
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.slug,
    t.name,
    t.short_name,
    t.tagline,
    t.logo_url,
    t.map_image_url,
    t.layout_preset,
    t.font_pairing,
    t.palette,
    t.status
  FROM public.tenants t
  WHERE t.slug = lower(trim(p_slug))
  LIMIT 1;
$$;

-- Public read-only RPC to list colleges on the root College Selector page
CREATE OR REPLACE FUNCTION public.list_public_tenants()
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  short_name TEXT,
  tagline TEXT,
  logo_url TEXT,
  layout_preset public.layout_preset,
  font_pairing public.font_pairing,
  palette JSONB,
  status public.tenant_status
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.slug,
    t.name,
    t.short_name,
    t.tagline,
    t.logo_url,
    t.layout_preset,
    t.font_pairing,
    t.palette,
    t.status
  FROM public.tenants t
  ORDER BY t.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_tenant_branding(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_public_tenants() TO anon, authenticated;
