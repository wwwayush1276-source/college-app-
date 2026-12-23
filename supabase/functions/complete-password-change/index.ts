import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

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

    const { error: updErr } = await auth.adminClient.auth.admin.updateUserById(auth.user.id, {
      app_metadata: {
        ...existingAppMeta,
        must_change_password: false,
      },
    });

    if (updErr) {
      return jsonResponse({ error: updErr.message }, 400);
    }

    return jsonResponse({ cleared: true });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
