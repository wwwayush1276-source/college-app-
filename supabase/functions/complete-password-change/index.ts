import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';
import { PasswordSchema } from '../_shared/password.ts';

const CompletePasswordChangeSchema = z.object({
  new_password: PasswordSchema,
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const auth = await requireAuth(req);
    const existingAppMeta = (auth.user.app_metadata ?? {}) as Record<string, unknown>;
    if (existingAppMeta.must_change_password !== true) {
      return jsonResponse({ error: 'No password change is pending for this account' }, 403);
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON request body' }, 400);
    }

    const parsed = CompletePasswordChangeSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse(
        { error: parsed.error.issues[0]?.message ?? 'Password does not meet security requirements' },
        400
      );
    }

    const { error: updErr } = await auth.adminClient.auth.admin.updateUserById(auth.user.id, {
      password: parsed.data.new_password,
      app_metadata: {
        ...existingAppMeta,
        must_change_password: false,
      },
    });

    if (updErr) {
      console.error('complete-password-change failed:', updErr);
      return jsonResponse({ error: 'Unable to update password right now.' }, 400);
    }

    return jsonResponse({ cleared: true });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    return jsonResponse({ error: 'Unexpected server error' }, 500);
  }
});
