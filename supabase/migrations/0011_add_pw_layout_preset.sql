-- 0011_add_pw_layout_preset.sql
-- Add 4th PW-style learning hub layout preset ('edtech_pw') to colleges and college_requests.

ALTER TABLE public.colleges
  DROP CONSTRAINT IF EXISTS chk_colleges_theme_config_keys;

ALTER TABLE public.colleges
  ADD CONSTRAINT chk_colleges_theme_config_keys CHECK (
    theme_config ?& ARRAY['layout_preset', 'font_pairing', 'palette']
    AND (theme_config ->> 'layout_preset') IN ('modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw')
    AND (theme_config ->> 'font_pairing') IN ('jakarta_mono', 'merriweather_source', 'dm_sans_inter')
    AND (theme_config -> 'palette') ?& ARRAY['primary', 'secondary', 'accent', 'background', 'surface', 'surfaceMuted', 'text', 'textMuted', 'border']
  );

DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.college_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%layout_preset%'
  LOOP
    EXECUTE format('ALTER TABLE public.college_requests DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.college_requests
  ADD CONSTRAINT chk_college_requests_layout_preset CHECK (
    layout_preset IN ('modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw')
  );
