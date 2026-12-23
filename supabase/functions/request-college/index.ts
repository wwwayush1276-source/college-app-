import { z } from 'https://esm.sh/zod@3.24.2';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { isReservedSlug } from '../_shared/reservedSlugs.ts';

const RequestCollegeSchema = z.object({
  college_name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers, and hyphens')
    .min(2)
    .max(48)
    .refine((s) => !isReservedSlug(s), (s) => ({
      message: `Slug "${s}" is reserved by the platform. Please choose a different college slug.`,
    })),
  short_name: z.string().trim().min(2).max(24),
  tagline: z.string().trim().max(180).default('Unified Campus Operating System'),
  layout_preset: z.enum(['modern_dark', 'classic_academic', 'minimalist_light', 'edtech_pw']).default('minimalist_light'),
  font_pairing: z.enum(['jakarta_mono', 'merriweather_source', 'dm_sans_inter']).default('dm_sans_inter'),
  requester_name: z.string().trim().min(2).max(120),
  requester_email: z.string().trim().email().max(160),
  notes: z.string().trim().max(500).optional(),
  website: z.string().optional(),
});

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const adminEmail = Deno.env.get('SUPER_ADMIN_EMAIL');
    const appUrl = Deno.env.get('APP_URL');

    if (!supabaseUrl || !serviceKey) {
      return jsonResponse({ error: 'Missing Supabase server configuration' }, 500);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }
    const input = RequestCollegeSchema.parse(body);

    // Honeypot check: silently succeed without inserting or emailing
    if (input.website && input.website.trim().length > 0) {
      return jsonResponse({ request: null, email_sent: false }, 201);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const normalizedEmail = input.requester_email.toLowerCase();
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      null;
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const { count: emailCount, error: emailCountErr } = await adminClient
      .from('college_requests')
      .select('id', { count: 'exact', head: true })
      .eq('requester_email', normalizedEmail)
      .gte('created_at', oneHourAgo);

    if (emailCountErr) {
      console.error('request-college emailCountErr:', emailCountErr);
      return jsonResponse({ error: 'Unable to validate request limit right now.' }, 500);
    }
    if ((emailCount ?? 0) >= 3) {
      return jsonResponse({ error: 'Too many requests from this email. Please try again later.' }, 429);
    }

    if (clientIp) {
      const { count: ipCount, error: ipCountErr } = await adminClient
        .from('college_requests')
        .select('id', { count: 'exact', head: true })
        .eq('ip', clientIp)
        .gte('created_at', oneHourAgo);

      if (ipCountErr) {
        console.error('request-college ipCountErr:', ipCountErr);
        return jsonResponse({ error: 'Unable to validate request limit right now.' }, 500);
      }
      if ((ipCount ?? 0) >= 3) {
        return jsonResponse({ error: 'Too many requests from this IP address. Please try again later.' }, 429);
      }
    }

    // Check slug availability across existing colleges and pending requests before insert
    const [{ data: existingCollege, error: colLookupErr }, { data: pendingRequest, error: reqLookupErr }] =
      await Promise.all([
        adminClient.from('colleges').select('id').eq('slug', input.slug).maybeSingle(),
        adminClient
          .from('college_requests')
          .select('id')
          .eq('slug', input.slug)
          .eq('status', 'pending')
          .maybeSingle(),
      ]);

    if (colLookupErr || reqLookupErr) {
      console.error('request-college slug lookup error:', colLookupErr ?? reqLookupErr);
      return jsonResponse({ error: 'Unable to verify college slug availability.' }, 500);
    }
    if (existingCollege || pendingRequest) {
      return jsonResponse({ error: 'That college slug is already taken' }, 409);
    }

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
        requester_email: normalizedEmail,
        ip: clientIp,
        notes: input.notes ?? null,
        status: 'pending',
      })
      .select()
      .single();

    if (insErr) {
      console.error('request-college insert error:', insErr);
      if (insErr.code === '23505') {
        return jsonResponse({ error: 'That college slug is already taken' }, 409);
      }
      return jsonResponse({ error: 'Unable to submit college request.' }, 400);
    }

    let emailSent = false;
    if (!resendKey || !adminEmail || !appUrl) {
      console.warn('Skipping college request email: missing RESEND_API_KEY, SUPER_ADMIN_EMAIL, or APP_URL.');
    } else {
      const safeCollegeName = escapeHtml(input.college_name);
      const safeSlug = escapeHtml(input.slug);
      const safeShortName = escapeHtml(input.short_name);
      const safeRequesterName = escapeHtml(input.requester_name);
      const safeRequesterEmail = escapeHtml(normalizedEmail);
      const safeNotes = input.notes ? escapeHtml(input.notes) : '';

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
            <p><strong>College:</strong> ${safeCollegeName} (<code>/${safeSlug}</code>)</p>
            <p><strong>Short Name:</strong> ${safeShortName}</p>
            <p><strong>Theme Preset:</strong> ${escapeHtml(input.layout_preset)}</p>
            <p><strong>Requester:</strong> ${safeRequesterName} (${safeRequesterEmail})</p>
            ${safeNotes ? `<p><strong>Notes:</strong> ${safeNotes}</p>` : ''}
            <p><a href="${escapeHtml(appUrl)}/platform-admin">Open Super Admin Panel to Approve or Reject</a></p>
          `,
        }),
      });
      emailSent = emailRes.ok;
    }

    return jsonResponse({ request: requestRow, email_sent: emailSent }, 201);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return jsonResponse({ error: err.issues[0]?.message ?? 'Invalid request fields', details: err.flatten() }, 400);
    }
    return jsonResponse({ error: 'Unexpected server error' }, 500);
  }
});
