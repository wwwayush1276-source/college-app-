import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Must be a 6-digit hex color');

const BrandingUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  short_name: z.string().trim().min(2).max(24),
  tagline: z.string().trim().max(180),
  logo_url: z.string().url().max(500).nullable().optional(),
  map_image_url: z.string().url().max(500).nullable().optional(),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw']),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']),
  palette: z.object({
    primary: HexColor,
    secondary: HexColor,
    accent: HexColor,
    background: HexColor,
    surface: HexColor,
    surfaceMuted: HexColor,
    text: HexColor,
    textMuted: HexColor,
    border: HexColor,
  }),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const auth = await requireAuth(req);
    if (auth.role !== 'college_admin' || !auth.collegeId) {
      return jsonResponse({ error: 'College Admin privileges required' }, 403);
    }

    const body = await req.json();
    const input = BrandingUpdateSchema.parse(body);

    const { data: college, error } = await auth.adminClient
      .from('colleges')
      .update({
        name: input.name,
        short_name: input.short_name,
        tagline: input.tagline,
        logo_url: input.logo_url ?? null,
        map_image_url: input.map_image_url ?? null,
        theme_config: {
          layout_preset: input.layout_preset,
          font_pairing: input.font_pairing,
          palette: input.palette,
        },
      })
      .eq('id', auth.collegeId)
      .select()
      .single();

    if (error) {
      return jsonResponse({ error: error.message }, 400);
    }

    await auth.adminClient.from('audit_logs').insert({
      college_id: auth.collegeId,
      actor_user_id: auth.user.id,
      actor_email: auth.user.email,
      actor_role: auth.role,
      action: 'BRAND_UPDATED',
      target_type: 'college',
      target_id: auth.collegeId,
      severity: 'info',
      metadata: {
        layout_preset: input.layout_preset,
        font_pairing: input.font_pairing,
      },
    });

    return jsonResponse({ college });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    if (err instanceof z.ZodError) {
      return jsonResponse({ error: 'Invalid branding payload', details: err.flatten() }, 400);
    }
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
