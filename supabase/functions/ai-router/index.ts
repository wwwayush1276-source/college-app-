import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

const REQUEST_TIMEOUT_MS = 15_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_CALLS = 20;
const MAX_OUTPUT_TOKENS_NUDGE = 320;
const MAX_OUTPUT_TOKENS_ASK = 220;

// In-memory per-user sliding window rate limiter (20 calls / minute)
const userCallTimestamps = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (userCallTimestamps.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_CALLS) {
    userCallTimestamps.set(userId, recent);
    return true;
  }
  recent.push(now);
  userCallTimestamps.set(userId, recent);
  return false;
}

const CourseStatSchema = z
  .object({
    course_code: z.string().trim().min(1).max(32),
    classes_held: z.coerce.number().int().min(0).max(10_000),
    classes_attended: z.coerce.number().int().min(0).max(10_000),
    current_pct: z.coerce.number().min(0).max(100),
    classes_remaining: z.coerce.number().int().min(0).max(10_000),
    classes_needed: z.coerce.number().int().min(0).max(10_000),
    can_miss: z.coerce.number().int().min(-10_000).max(10_000),
    risk_level: z.enum(['safe', 'watch', 'at_risk', 'cannot_recover']),
  })
  .strict();

type CourseStat = z.infer<typeof CourseStatSchema>;

// Strictly validate feature + payload; any client-sent systemPrompt is ignored
const RouterRequestSchema = z.discriminatedUnion('feature', [
  z.object({
    feature: z.literal('attendance_nudge'),
    language: z.enum(['en', 'hi']).optional().default('en'),
    payload: z.array(CourseStatSchema).max(3),
    simulateFailover: z.boolean().optional().default(false),
  }),
  z.object({
    feature: z.literal('ask_campus'),
    payload: z
      .string()
      .trim()
      .min(2, 'Please enter a question')
      .max(300, 'Question must be 300 characters or fewer'),
    simulateFailover: z.boolean().optional().default(false),
  }),
]);

const AttendanceOutputSchema = z.object({
  message: z.string().trim().min(1).max(399),
  action_plan: z.array(z.string().trim().min(1).max(200)).max(3),
});

const AskCampusOutputSchema = z
  .object({
    branch: z.string().trim().min(1).max(80).optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
    fee_status: z.enum(['paid', 'partial', 'pending', 'overdue']).optional(),
    max_attendance_pct: z.coerce.number().min(0).max(100).optional(),
    search: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

function stripNullishOptionalValues(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    cleaned[k] = v;
  }
  return cleaned;
}

function buildServerSystemPrompt(feature: 'attendance_nudge' | 'ask_campus', language: 'en' | 'hi'): string {
  if (feature === 'attendance_nudge') {
    const targetLang = language === 'hi' ? 'Hindi (Devanagari script)' : 'English';
    return [
      `You are a kind, supportive university attendance advisor writing in ${targetLang}.`,
      'Given ONLY numeric attendance statistics per course_code, return strict JSON matching:',
      '{"message": string, "action_plan": string[]}',
      'Constraints:',
      '- "message" must be warm, encouraging, concise, and strictly under 400 characters.',
      '- "action_plan" must contain at most 3 short, practical bullet items.',
      '- Use only the exact numbers and course codes provided; do not invent names or figures.',
    ].join('\n');
  }

  return [
    "Convert the admin's student-directory question into a JSON object with ONLY the applicable keys from this allow-list:",
    '{',
    '  "branch": string (optional department/branch name mentioned),',
    '  "semester": integer 1..12 (optional),',
    '  "fee_status": "paid" | "partial" | "pending" | "overdue" (optional),',
    '  "max_attendance_pct": number 0..100 (optional; e.g. "below 75%" -> 75),',
    '  "search": string (optional partial name, roll number, or email)',
    '}',
    'Rules:',
    '- Return ONLY valid JSON with no markdown, no explanation, and no unknown keys.',
    '- Omit keys that are not mentioned in the question.',
  ].join('\n');
}

function buildAttendanceFallback(courses: CourseStat[], language: 'en' | 'hi') {
  if (courses.length === 0) {
    return language === 'hi'
      ? {
          message: 'अभी आपकी किसी भी विषय में उपस्थिति चेतावनी नहीं है।',
          action_plan: [] as string[],
        }
      : {
          message: 'No enrolled courses found for attendance projection yet.',
          action_plan: [] as string[],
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

interface ProviderConfig {
  apiKey: string;
  model: string;
  endpoint: string;
  providerName: string;
}

function resolveEndpoint(explicitUrl: string | undefined, model: string, apiKey: string): string {
  if (explicitUrl && explicitUrl.trim()) return explicitUrl.trim();
  const m = model.toLowerCase();
  if (m.startsWith('gemini')) {
    return 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
  }
  if (apiKey.startsWith('gsk_')) {
    return 'https://api.groq.com/openai/v1/chat/completions';
  }
  if (m.startsWith('deepseek')) {
    return 'https://api.deepseek.com/v1/chat/completions';
  }
  return 'https://api.openai.com/v1/chat/completions';
}

function resolveProviderName(
  explicitName: string | undefined,
  endpoint: string,
  model: string,
  apiKey: string
): string {
  if (explicitName && explicitName.trim()) return explicitName.trim();
  const url = endpoint.toLowerCase();
  if (url.includes('generativelanguage.googleapis.com') || model.toLowerCase().startsWith('gemini')) {
    return 'Google Gemini';
  }
  if (url.includes('api.groq.com') || apiKey.startsWith('gsk_')) return 'Groq';
  if (url.includes('api.deepseek.com') || model.toLowerCase().startsWith('deepseek')) return 'DeepSeek';
  if (url.includes('openrouter.ai')) return 'OpenRouter';
  if (url.includes('api.openai.com')) return 'OpenAI';
  try {
    return new URL(endpoint).hostname;
  } catch {
    return 'OpenAI-Compatible Provider';
  }
}

function getPrimaryProvider(): ProviderConfig | null {
  const apiKey = Deno.env.get('LLM_API_KEY')?.trim();
  const model = Deno.env.get('LLM_MODEL')?.trim();
  if (!apiKey || !model) return null;
  const endpoint = resolveEndpoint(Deno.env.get('LLM_API_URL'), model, apiKey);
  return {
    apiKey,
    model,
    endpoint,
    providerName: resolveProviderName(Deno.env.get('LLM_PROVIDER'), endpoint, model, apiKey),
  };
}

function getFailoverProvider(): ProviderConfig | null {
  const apiKey = (Deno.env.get('LLM_FAILOVER_API_KEY') ?? Deno.env.get('LLM_API_KEY'))?.trim();
  const model = (Deno.env.get('LLM_FAILOVER_MODEL') ?? Deno.env.get('LLM_FALLBACK_MODEL'))?.trim();
  if (!apiKey || !model) return null;
  const endpoint = resolveEndpoint(Deno.env.get('LLM_FAILOVER_API_URL'), model, apiKey);
  return {
    apiKey,
    model,
    endpoint,
    providerName: resolveProviderName(Deno.env.get('LLM_FAILOVER_PROVIDER'), endpoint, model, apiKey),
  };
}

interface ProviderCallResult {
  text: string;
  parsed: unknown;
  provider: string;
  modelId: string;
  rawUsage?: unknown;
  inputChars: number;
  outputChars: number;
}

async function callProvider(
  cfg: ProviderConfig,
  feature: 'attendance_nudge' | 'ask_campus',
  systemPrompt: string,
  userContent: string
): Promise<{ ok: true; data: ProviderCallResult } | { ok: false; reason: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const maxTokens = feature === 'ask_campus' ? MAX_OUTPUT_TOKENS_ASK : MAX_OUTPUT_TOKENS_NUDGE;
  const inputChars = systemPrompt.length + userContent.length;

  try {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: feature === 'ask_campus' ? 0 : 0.4,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status} from ${cfg.providerName}` };
    }

    const rawJson = await res.json();
    const content = rawJson?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return { ok: false, reason: `Empty completion from ${cfg.providerName}` };
    }

    const decoded = JSON.parse(content);
    const validated =
      feature === 'attendance_nudge'
        ? AttendanceOutputSchema.safeParse(decoded)
        : AskCampusOutputSchema.safeParse(stripNullishOptionalValues(decoded));

    if (!validated.success) {
      return { ok: false, reason: `Output schema mismatch from ${cfg.providerName}` };
    }

    const rawUsage = rawJson?.usageMetadata
      ? { usageMetadata: rawJson.usageMetadata }
      : rawJson?.usage
      ? { usage: rawJson.usage }
      : undefined;

    const actualModelId =
      typeof rawJson?.model === 'string' && rawJson.model.trim() ? rawJson.model.trim() : cfg.model;

    return {
      ok: true,
      data: {
        text: JSON.stringify(validated.data),
        parsed: validated.data,
        provider: cfg.providerName,
        modelId: actualModelId,
        rawUsage,
        inputChars,
        outputChars: content.length,
      },
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? `${cfg.providerName} timed out after ${REQUEST_TIMEOUT_MS / 1000}s`
        : err instanceof Error
        ? err.message
        : `Request error calling ${cfg.providerName}`;
    return { ok: false, reason: msg };
  } finally {
    clearTimeout(timeoutId);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    // Verifies JWT and rejects suspended colleges via _shared/auth.ts
    const auth = await requireAuth(req);

    if (isRateLimited(auth.user.id)) {
      return jsonResponse({ error: 'Rate limit exceeded: max 20 AI requests per minute.' }, 429);
    }

    const body = await req.json().catch(() => ({}));
    const input = RouterRequestSchema.parse(body);

    if (input.feature === 'ask_campus' && auth.role !== 'college_admin') {
      return jsonResponse({ error: 'Only college admins can use Ask Campus' }, 403);
    }
    if (input.feature === 'attendance_nudge' && auth.role !== 'student') {
      return jsonResponse({ error: 'Only student accounts can request attendance advice' }, 403);
    }

    const language = input.feature === 'attendance_nudge' ? input.language : 'en';
    const systemPrompt = buildServerSystemPrompt(input.feature, language);
    const userContent =
      input.feature === 'attendance_nudge'
        ? JSON.stringify({ courses: input.payload })
        : input.payload;

    // Only honour simulateFailover for college_admin or super_admin
    const honourFailover =
      Boolean(input.simulateFailover) &&
      (auth.role === 'college_admin' || auth.role === 'super_admin');

    const primary = getPrimaryProvider();
    const failover = getFailoverProvider();
    const tierPrimary =
      input.feature === 'ask_campus' ? 'Tier 1 - Fast Router' : 'Tier 2 - Reasoning Engine';
    const groundedSummary =
      input.feature === 'ask_campus'
        ? 'Zero-PII allow-listed schema -> search_students_paginated'
        : `attendance_projection() numeric stats (${input.payload.length} course(s), ${language})`;

    let primaryFailureReason: string | undefined;

    if (!honourFailover && primary) {
      const primaryRes = await callProvider(primary, input.feature, systemPrompt, userContent);
      if (primaryRes.ok) {
        return jsonResponse({
          text: primaryRes.data.text,
          source: 'llm',
          telemetry: {
            tier: tierPrimary,
            provider: primaryRes.data.provider,
            modelId: primaryRes.data.modelId,
            status: 'Primary OK',
            routingReason: `Server-managed prompt for ${input.feature}`,
            rawUsage: primaryRes.data.rawUsage,
            fallbackChars: {
              inputChars: primaryRes.data.inputChars,
              outputChars: primaryRes.data.outputChars,
            },
            groundedContextSummary: groundedSummary,
            structuredOutput: primaryRes.data.parsed,
          },
        });
      }
      primaryFailureReason = primaryRes.reason;
    } else if (honourFailover) {
      primaryFailureReason = 'Admin simulateFailover enabled';
    } else {
      primaryFailureReason = 'Primary provider not configured';
    }

    if (failover) {
      const failoverRes = await callProvider(failover, input.feature, systemPrompt, userContent);
      if (failoverRes.ok) {
        return jsonResponse({
          text: failoverRes.data.text,
          source: 'llm',
          telemetry: {
            tier: 'Tier 3 - Failover Backup',
            provider: failoverRes.data.provider,
            modelId: failoverRes.data.modelId,
            status: 'Failover Triggered',
            failoverReason: primaryFailureReason,
            routingReason: `Failed over to ${failoverRes.data.provider} (${failoverRes.data.modelId})`,
            rawUsage: failoverRes.data.rawUsage,
            fallbackChars: {
              inputChars: failoverRes.data.inputChars,
              outputChars: failoverRes.data.outputChars,
            },
            groundedContextSummary: groundedSummary,
            structuredOutput: failoverRes.data.parsed,
          },
        });
      }
      primaryFailureReason = `${primaryFailureReason}; failover failed: ${failoverRes.reason}`;
    }

    // All providers failed or unconfigured -> deterministic fallback
    if (input.feature === 'attendance_nudge') {
      const fallback = buildAttendanceFallback(input.payload, language);
      const text = JSON.stringify(fallback);
      return jsonResponse({
        text,
        source: 'fallback',
        telemetry: {
          tier: 'Tier 3 - Failover Backup',
          provider: 'Deterministic Template',
          modelId: 'deterministic-template',
          status: 'Failover Triggered',
          failoverReason: primaryFailureReason,
          routingReason: `Deterministic ${language.toUpperCase()} fallback template`,
          fallbackChars: { inputChars: userContent.length, outputChars: text.length },
          groundedContextSummary: groundedSummary,
          structuredOutput: fallback,
        },
      });
    }

    // ask_campus fallback -> empty filter object
    return jsonResponse({
      text: '{}',
      source: 'fallback',
      telemetry: {
        tier: 'Tier 3 - Failover Backup',
        provider: 'Deterministic Template',
        modelId: 'deterministic-template',
        status: 'Failover Triggered',
        failoverReason: primaryFailureReason,
        routingReason: 'Empty filter object fallback when AI providers are unavailable',
        fallbackChars: { inputChars: userContent.length, outputChars: 2 },
        groundedContextSummary: groundedSummary,
        structuredOutput: {},
      },
    });
  } catch (err) {
    if (err instanceof ResponseError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    if (err instanceof z.ZodError) {
      return jsonResponse({ error: err.issues[0]?.message ?? 'Invalid request', details: err.flatten() }, 400);
    }
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error' }, 500);
  }
});
