import { z } from 'https://esm.sh/zod@3.24.2';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const RequestCollegeSchema = z.object({
  college_name: z.string().trim().min(2).max(120),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).min(2).max(48),
  short_name: z.string().trim().min(2).max(24),
  tagline: z.string().trim().max(180).default('Unified Campus Operating System'),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light']).default('minimalist_light'),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']).default('dm_sans_inter'),
  requester_name: z.string().trim().min(2).max(120),
  requester_email: z.string().trim().email().max(160),
  admin_password: z.string().min(8).max(72),
  notes: z.string().trim().max(500).optional(),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const adminEmail = Deno.env.get('SUPER_ADMIN_EMAIL') || 'www.ayush1276@gmail.com';
    const appUrl = Deno.env.get('APP_URL') || 'https://college-app-yckq-q5f1o8q6a-codeophiles.vercel.app';

    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Missing Supabase server configuration' }, 500);
    }

    const body = await req.json();
    const input = RequestCollegeSchema.parse(body);

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: requestRow, error: insErr } = await adminClient
      .from('college_requests')
      .insert({
        college_name: input.college_name,
        slug: input.slug,
        short_name: input.short_name,
        tagline: input.tagline,
        layout_preset: input.layout_preset,
        font_pairing: input.font_pairing,
        requester_name: input.requester_name,
        requester_email: input.requester_email.toLowerCase(),
        admin_password: input.admin_password,
        notes: input.notes ?? null,
        status: 'pending',
      })
      .select()
      .single();

    if (insErr) {
      return jsonResponse({ error: insErr.message }, 400);
    }

    let emailSent = false;
    if (resendKey) {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'CampusOS <onboarding@resend.dev>',
          to: [adminEmail],
          subject: `New College Approval Request: ${input.college_name}`,
          html: `
            <h2>New College Onboarding Request</h2>
            <p><strong>College:</strong> ${input.college_name} (<code>/${input.slug}</code>)</p>
            <p><strong>Short Name:</strong> ${input.short_name}</p>
            <p><strong>Theme Preset:</strong> ${input.layout_preset}</p>
            <p><strong>Requester:</strong> ${input.requester_name} (${input.requester_email})</p>
            ${input.notes ? `<p><strong>Notes:</strong> ${input.notes}</p>` : ''}
            <p><a href="${appUrl}/platform-admin">Open Super Admin Panel to Approve or Reject</a></p>
          `,
        }),
      });
      emailSent = emailRes.ok;
    }

    return jsonResponse({ request: requestRow, email_sent: emailSent }, 201);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return jsonResponse({ error: 'Invalid request fields', details: err.flatten() }, 400);
    }
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
