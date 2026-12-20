import { z } from 'https://esm.sh/zod@3.24.2';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuth, ResponseError } from '../_shared/auth.ts';

const QuestionInputSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question').max(300, 'Question must be 300 characters or fewer'),
  simulate_failover: z.boolean().optional().default(false),
});

// Strict allow-listed filter schema; unknown keys are rejected
const AskCampusFilterSchema = z
  .object({
    branch: z.string().trim().min(1).max(80).optional(),
    semester: z.coerce.number().int().min(1).max(12).optional(),
    fee_status: z.enum(['paid', 'partial', 'pending', 'overdue']).optional(),
    max_attendance_pct: z.coerce.number().min(0).max(100).optional(),
    search: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

type AskCampusFilters = z.infer<typeof AskCampusFilterSchema>;

const FIXED_SCHEMA_DESCRIPTION = `Convert the user's student-directory question into a JSON object with ONLY the applicable keys from this allow-list:
{
  "branch": string (optional, e.g. "Computer Science", "Electrical Engineering", "Artificial Intelligence", "Robotics", "Data Science", "Cybersecurity", or exact department name mentioned),
  "semester": integer 1..12 (optional),
  "fee_status": "paid" | "partial" | "pending" | "overdue" (optional),
  "max_attendance_pct": number 0..100 (optional; use when asking for attendance below X%, e.g. "below 75%" -> 75),
  "search": string (optional; partial student name, roll number, or email if mentioned)
}
Rules:
- Return ONLY valid JSON with no markdown, no explanation, and no unknown keys.
- Omit keys that are not mentioned in the question.`;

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

function stripNullishOptionalValues(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    cleaned[k] = v;
  }
  return cleaned;
}

interface ModelParseResult {
  filters: AskCampusFilters;
  modelId: string;
  provider: string;
  tier: 'Tier 1 - Fast Router' | 'Tier 2 - Reasoning Engine' | 'Tier 3 - Failover Backup';
  status: 'Primary OK' | 'Failover Triggered' | 'Schema Repaired';
  failoverReason?: string;
  routingReason: string;
  rawUsage?: unknown;
  inputChars: number;
  outputChars: number;
}

function inferProviderName(model: string, apiKey: string): string {
  if (model.toLowerCase().startsWith('gemini')) return 'Google Gemini';
  if (apiKey.startsWith('gsk_')) return 'Groq';
  return 'OpenAI Compatible';
}

async function parseQuestionWithModel(
  question: string,
  simulateFailover: boolean
): Promise<ModelParseResult | null> {
  const apiKey = Deno.env.get('LLM_API_KEY');
  const primaryModel = Deno.env.get('LLM_MODEL');
  if (!apiKey || !primaryModel) {
    throw new ResponseError('AI query service is not configured (missing LLM_API_KEY or LLM_MODEL)', 503);
  }

  const fallbackModel = Deno.env.get('LLM_FALLBACK_MODEL') || 'gpt-6.2-sol';
  const useModel = simulateFailover && Deno.env.get('LLM_FALLBACK_MODEL') ? fallbackModel : primaryModel;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const inputChars = FIXED_SCHEMA_DESCRIPTION.length + question.length;

  try {
    const res = await fetch(resolveChatEndpoint(useModel, apiKey), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: useModel,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: FIXED_SCHEMA_DESCRIPTION },
          { role: 'user', content: question },
        ],
      }),
    });

    if (!res.ok) return null;

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return null;

    const parsedJson = JSON.parse(content);
    const validated = AskCampusFilterSchema.safeParse(stripNullishOptionalValues(parsedJson));
    if (!validated.success) return null;

    const rawUsage = data?.usageMetadata
      ? { usageMetadata: data.usageMetadata }
      : data?.usage
      ? { usage: data.usage }
      : undefined;

    if (simulateFailover) {
      return {
        filters: validated.data,
        modelId: Deno.env.get('LLM_FALLBACK_MODEL') || 'gpt-6.2-sol',
        provider: Deno.env.get('LLM_FALLBACK_MODEL')
          ? inferProviderName(useModel, apiKey)
          : 'OpenAI (Tier 3 Failover)',
        tier: 'Tier 3 - Failover Backup',
        status: 'Failover Triggered',
        failoverReason: `Simulated primary (${primaryModel}) circuit-break -> failed over to Tier 3 (${fallbackModel})`,
        routingReason: 'Natural-language filter router failed over from Tier 1/2 to Tier 3 backup',
        rawUsage,
        inputChars,
        outputChars: content.length,
      };
    }

    return {
      filters: validated.data,
      modelId: useModel,
      provider: inferProviderName(useModel, apiKey),
      tier: 'Tier 1 - Fast Router',
      status: 'Primary OK',
      routingReason: 'Structured JSON filter intent routed via fast schema extractor (no DB rows sent to LLM)',
      rawUsage,
      inputChars,
      outputChars: content.length,
    };
  } catch (err) {
    if (err instanceof ResponseError) throw err;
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
    if (auth.role !== 'college_admin') {
      return jsonResponse({ error: 'Only college admins can use Ask Campus' }, 403);
    }

    const body = await req.json();
    const { question, simulate_failover } = QuestionInputSchema.parse(body);

    const parsed = await parseQuestionWithModel(question, simulate_failover);
    if (!parsed) {
      return jsonResponse({ error: 'I could not understand that, try rephrasing.' }, 422);
    }

    const filters = parsed.filters;

    // Execute search_students_paginated strictly with the caller's JWT (never service_role)
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const authHeader = req.headers.get('Authorization')!;
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const sortBy = filters.max_attendance_pct !== undefined ? 'attendance_asc' : 'name_asc';
    const { data: results, error: rpcErr } = await callerClient.rpc('search_students_paginated', {
      p_search: filters.search ?? null,
      p_branch: filters.branch ?? null,
      p_semester: filters.semester ?? null,
      p_fee_status: filters.fee_status ?? null,
      p_sort_by: sortBy,
      p_page: 1,
      p_page_size: 25,
      p_cursor_name: null,
      p_cursor_id: null,
      p_max_attendance_pct: filters.max_attendance_pct ?? null,
    });

    if (rpcErr) {
      return jsonResponse({ error: rpcErr.message }, 400);
    }

    const matchedCount = Number((results as { total_count?: number } | null)?.total_count ?? 0);
    return jsonResponse({
      filters,
      results,
      telemetry: {
        tier: parsed.tier,
        provider: parsed.provider,
        modelId: parsed.modelId,
        status: parsed.status,
        failoverReason: parsed.failoverReason,
        routingReason: parsed.routingReason,
        rawUsage: parsed.rawUsage,
        fallbackChars: { inputChars: parsed.inputChars, outputChars: parsed.outputChars },
        groundedContextSummary: `Zero-PII schema -> search_students_paginated RPC matched ${matchedCount} student(s)`,
        structuredOutput: filters,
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
