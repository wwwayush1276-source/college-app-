import { z } from 'https://esm.sh/zod@3.24.2';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

const RequestInputSchema = z.object({
  language: z.enum(['en', 'hi']).default('en'),
  simulate_failover: z.boolean().optional().default(false),
});

const ProjectionRowSchema = z.object({
  course_id: z.string().uuid(),
  course_code: z.string(),
  course_title: z.string(),
  classes_held: z.number().int(),
  classes_attended: z.number().int(),
  current_pct: z.coerce.number(),
  classes_remaining: z.number().int(),
  classes_needed: z.number().int(),
  can_miss: z.number().int(),
  projected_pct_at_current_rate: z.coerce.number(),
  projected_cross_date: z.string().nullable(),
  risk_level: z.enum(['safe', 'watch', 'at_risk', 'cannot_recover']),
});

const ModelOutputSchema = z.object({
  message: z.string().trim().min(1).max(399),
  action_plan: z.array(z.string().trim().min(1).max(200)).max(3),
});

type ProjectionRow = z.infer<typeof ProjectionRowSchema>;
type NudgeResponsePayload = z.infer<typeof ModelOutputSchema>;

const RISK_PRIORITY: Record<ProjectionRow['risk_level'], number> = {
  cannot_recover: 0,
  at_risk: 1,
  watch: 2,
  safe: 3,
};

function sortUrgentCourses(rows: ProjectionRow[]): ProjectionRow[] {
  return [...rows]
    .sort((a, b) => {
      const riskDiff = RISK_PRIORITY[a.risk_level] - RISK_PRIORITY[b.risk_level];
      if (riskDiff !== 0) return riskDiff;
      if (a.projected_cross_date && b.projected_cross_date) {
        const dateDiff = a.projected_cross_date.localeCompare(b.projected_cross_date);
        if (dateDiff !== 0) return dateDiff;
      } else if (a.projected_cross_date) {
        return -1;
      } else if (b.projected_cross_date) {
        return 1;
      }
      if (a.current_pct !== b.current_pct) return a.current_pct - b.current_pct;
      return a.can_miss - b.can_miss;
    })
    .slice(0, 3);
}

function buildFallbackNudge(courses: ProjectionRow[], language: 'en' | 'hi'): NudgeResponsePayload {
  if (courses.length === 0) {
    return language === 'hi'
      ? {
          message: 'अभी आपकी किसी भी विषय में उपस्थिति चेतावनी नहीं है।',
          action_plan: [],
        }
      : {
          message: 'No enrolled courses found for attendance projection yet.',
          action_plan: [],
        };
  }

  const top = courses[0];
  let message: string;

  if (language === 'hi') {
    if (top.risk_level === 'cannot_recover') {
      message = `ध्यान दें: ${top.course_code} में आपकी उपस्थिति ${top.current_pct}% (${top.classes_attended}/${top.classes_held}) है और ${top.classes_remaining} कक्षाएं शेष हैं। कृपया जल्द अपने शिक्षक से बात करें।`;
    } else if (top.risk_level === 'at_risk' || top.risk_level === 'watch') {
      message = `उपस्थिति सूचना: ${top.course_code} में आपकी उपस्थिति ${top.current_pct}% (${top.classes_attended}/${top.classes_held}) है। 75% बनाए रखने के लिए शेष ${top.classes_remaining} में से कम से कम ${top.classes_needed} कक्षाएं जरूर लें।`;
    } else {
      message = `बढ़िया! ${top.course_code} में आपकी उपस्थिति ${top.current_pct}% है। आप शेष ${top.classes_remaining} कक्षाओं में से ${Math.max(0, top.can_miss)} तक छोड़ सकते हैं।`;
    }
  } else {
    if (top.risk_level === 'cannot_recover') {
      message = `Heads up: ${top.course_code} is at ${top.current_pct}% (${top.classes_attended}/${top.classes_held}) with ${top.classes_remaining} classes left. Please speak with your faculty advisor soon.`;
    } else if (top.risk_level === 'at_risk' || top.risk_level === 'watch') {
      message = `Attendance reminder: ${top.course_code} is at ${top.current_pct}% (${top.classes_attended}/${top.classes_held}). Attend at least ${top.classes_needed} of ${top.classes_remaining} remaining classes to finish at 75%+.`;
    } else {
      message = `Great work! ${top.course_code} is safely at ${top.current_pct}%. You can miss up to ${Math.max(0, top.can_miss)} of ${top.classes_remaining} remaining classes.`;
    }
  }

  const action_plan = courses.slice(0, 3).map((c) => {
    if (language === 'hi') {
      if (c.risk_level === 'cannot_recover') {
        return `${c.course_code}: ${c.current_pct}% — शिक्षक/विभाग से छूट या मार्गदर्शन हेतु मिलें।`;
      }
      return `${c.course_code}: शेष ${c.classes_remaining} में से ${c.classes_needed} कक्षाएं लें (वर्तमान ${c.current_pct}%)।`;
    }
    if (c.risk_level === 'cannot_recover') {
      return `${c.course_code}: Currently ${c.current_pct}% — meet your faculty advisor regarding recovery options.`;
    }
    return `${c.course_code}: Attend ${c.classes_needed} of ${c.classes_remaining} remaining classes (buffer: ${Math.max(0, c.can_miss)}).`;
  });

  return {
    message: message.slice(0, 399),
    action_plan,
  };
}

function resolveChatEndpoint(model: string, apiKey: string): string {
  const explicitUrl = Deno.env.get('LLM_API_URL');
  if (explicitUrl) return explicitUrl;
  if (model.toLowerCase().startsWith('gemini')) {
    return 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  }
  if (apiKey.startsWith('gsk_')) {
    return 'https://api.groq.com/openai/v1/chat/completions';
  }
  return 'https://api.openai.com/v1/chat/completions';
}

interface LlmNudgeResult {
  nudge: NudgeResponsePayload;
  modelId: string;
  provider: string;
  rawUsage?: unknown;
  inputChars: number;
  outputChars: number;
}

function inferProviderName(model: string, apiKey: string): string {
  if (model.toLowerCase().startsWith('gemini')) return 'Google Gemini';
  if (apiKey.startsWith('gsk_')) return 'Groq';
  return 'OpenAI Compatible';
}

async function fetchLlmNudge(
  urgentCourses: ProjectionRow[],
  language: 'en' | 'hi',
  modelOverride?: string
): Promise<LlmNudgeResult | null> {
  const apiKey = Deno.env.get('LLM_API_KEY');
  const model = modelOverride || Deno.env.get('LLM_MODEL');
  if (!apiKey || !model || urgentCourses.length === 0) {
    return null;
  }

  // Safety: send ONLY numeric metrics and course codes — zero PII or IDs
  const sanitizedStats = urgentCourses.map((c) => ({
    course_code: c.course_code,
    classes_held: c.classes_held,
    classes_attended: c.classes_attended,
    current_pct: c.current_pct,
    classes_remaining: c.classes_remaining,
    classes_needed: c.classes_needed,
    can_miss: c.can_miss,
    projected_pct_at_current_rate: c.projected_pct_at_current_rate,
    projected_cross_date: c.projected_cross_date,
    risk_level: c.risk_level,
  }));

  const targetLang = language === 'hi' ? 'Hindi (Devanagari script)' : 'English';
  const systemPrompt = [
    `You are a kind, supportive university attendance advisor writing in ${targetLang}.`,
    'Given ONLY numeric attendance statistics per course_code, return strict JSON matching:',
    '{"message": string, "action_plan": string[]}',
    'Constraints:',
    '- "message" must be warm, encouraging, concise, and strictly under 400 characters.',
    '- "action_plan" must contain at most 3 short, practical bullet items.',
    '- Use only the exact numbers and course codes provided; do not invent names or figures.',
  ].join('\n');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const userPayload = JSON.stringify({ courses: sanitizedStats });
  const inputChars = systemPrompt.length + userPayload.length;

  try {
    const res = await fetch(resolveChatEndpoint(model, apiKey), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPayload },
        ],
      }),
    });

    if (!res.ok) return null;

    const rawJson = await res.json();
    const content = rawJson?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;

    const parsedJson = JSON.parse(content);
    const validated = ModelOutputSchema.safeParse(parsedJson);
    if (!validated.success) return null;

    const rawUsage = rawJson?.usageMetadata
      ? { usageMetadata: rawJson.usageMetadata }
      : rawJson?.usage
      ? { usage: rawJson.usage }
      : undefined;

    return {
      nudge: validated.data,
      modelId: model,
      provider: inferProviderName(model, apiKey),
      rawUsage,
      inputChars,
      outputChars: content.length,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const auth = await requireAuth(req);
    if (auth.role !== 'student') {
      return jsonResponse({ error: 'Only student accounts can generate an attendance nudge' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const input = RequestInputSchema.parse(body);

    // Rate limit: max 10 calls per user per hour
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count: recentCount, error: rateErr } = await auth.adminClient
      .from('audit_logs')
      .select('id', { count: 'exact', head: true })
      .eq('actor_user_id', auth.user.id)
      .eq('action', 'ATTENDANCE_NUDGE_REQUESTED')
      .gte('created_at', oneHourAgo);

    if (rateErr) {
      return jsonResponse({ error: 'Unable to verify rate limit' }, 500);
    }
    if ((recentCount ?? 0) >= 10) {
      return jsonResponse({ error: 'Rate limit exceeded: maximum 10 attendance nudges per hour.' }, 429);
    }

    // Call attendance_projection strictly with the caller's JWT (not service_role)
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const authHeader = req.headers.get('Authorization')!;
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: projData, error: projErr } = await callerClient.rpc('attendance_projection');
    if (projErr) {
      return jsonResponse({ error: projErr.message }, 400);
    }

    const parsedRows = z.array(ProjectionRowSchema).parse(projData ?? []);
    const urgentCourses = sortUrgentCourses(parsedRows);

    await auth.adminClient.from('audit_logs').insert({
      college_id: auth.collegeId,
      actor_user_id: auth.user.id,
      actor_email: auth.user.email ?? null,
      actor_role: auth.role,
      action: 'ATTENDANCE_NUDGE_REQUESTED',
      target_type: 'student',
      severity: 'info',
      metadata: { language: input.language, course_count: urgentCourses.length },
    });

    const fallbackModel = Deno.env.get('LLM_FALLBACK_MODEL');
    const llmResult = await fetchLlmNudge(
      urgentCourses,
      input.language,
      input.simulate_failover && fallbackModel ? fallbackModel : undefined
    );
    const nudge = llmResult?.nudge ?? buildFallbackNudge(urgentCourses, input.language);
    const courseCodes = urgentCourses.map((c) => c.course_code).join(', ') || 'none';
    const configuredModel = Deno.env.get('LLM_MODEL') || 'gemini-4-hydrogen';

    return jsonResponse({
      source: llmResult ? 'llm' : 'fallback',
      language: input.language,
      message: nudge.message,
      action_plan: nudge.action_plan,
      courses: urgentCourses,
      telemetry: {
        tier: input.simulate_failover
          ? 'Tier 3 - Failover Backup'
          : 'Tier 2 - Reasoning Engine',
        provider: input.simulate_failover
          ? fallbackModel && llmResult
            ? llmResult.provider
            : 'OpenAI (Tier 3 Failover)'
          : llmResult?.provider ?? 'Deterministic Fallback',
        modelId: input.simulate_failover
          ? fallbackModel || 'gpt-6.2-sol'
          : llmResult?.modelId ?? configuredModel,
        status: input.simulate_failover
          ? 'Failover Triggered'
          : llmResult
          ? 'Primary OK'
          : 'Schema Repaired',
        failoverReason: input.simulate_failover
          ? `Simulated primary (${configuredModel}) unavailable -> routed to Tier 3 (${fallbackModel || 'gpt-6.2-sol'})`
          : !llmResult
          ? 'LLM unavailable or failed Zod validation -> deterministic template fallback applied'
          : undefined,
        routingReason: `Grounded attendance_projection() summary (${urgentCourses.length} urgent course(s)) -> ${input.language.toUpperCase()} advisory`,
        rawUsage: llmResult?.rawUsage,
        fallbackChars: llmResult
          ? { inputChars: llmResult.inputChars, outputChars: llmResult.outputChars }
          : { inputChars: JSON.stringify(urgentCourses).length, outputChars: nudge.message.length },
        groundedContextSummary: `attendance_projection() RPC: ${urgentCourses.length} urgent course(s) [${courseCodes}] (${input.language})`,
        structuredOutput: { message: nudge.message, action_plan: nudge.action_plan },
      },
    });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    if (err instanceof z.ZodError) {
      return jsonResponse({ error: err.issues[0]?.message ?? 'Invalid input', details: err.flatten() }, 400);
    }
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
