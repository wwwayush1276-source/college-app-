export type AITier =
  | 'Tier 1 - Fast Router'
  | 'Tier 2 - Reasoning Engine'
  | 'Tier 3 - Failover Backup';

export type AICallStatus =
  | 'Primary OK'
  | 'Failover Triggered'
  | 'Schema Repaired'
  | 'Error';

export interface ModelPricingEntry {
  modelId: string;
  tier: AITier | 'Comparison Baseline';
  provider: string;
  uncachedInputPer1M: number;
  cachedInputPer1M: number;
  outputPer1M: number;
}

/**
 * Centralized AI pricing table (USD per 1 Million tokens).
 *
 * NOTE: These rates are illustrative assumptions only and MUST be verified
 * against each provider's current official pricing page before relying on cost figures.
 */
export const BASELINE_COMPARISON_LABEL =
  'vs a hypothetical flagship model at assumed list prices (illustrative)';

export const AI_PRICING_TABLE: Record<string, ModelPricingEntry> = {
  // Tier 1 (Fast Router / High-Volume)
  'gpt-6-luna': {
    modelId: 'gpt-6-luna',
    tier: 'Tier 1 - Fast Router',
    provider: 'OpenAI',
    uncachedInputPer1M: 0.10,
    cachedInputPer1M: 0.01,
    outputPer1M: 0.50,
  },
  'claude-haiku-5.5': {
    modelId: 'claude-haiku-5.5',
    tier: 'Tier 1 - Fast Router',
    provider: 'Anthropic',
    uncachedInputPer1M: 0.10,
    cachedInputPer1M: 0.01,
    outputPer1M: 0.50,
  },
  'deepseek-v4.1-flash': {
    modelId: 'deepseek-v4.1-flash',
    tier: 'Tier 1 - Fast Router',
    provider: 'DeepSeek',
    uncachedInputPer1M: 0.30,
    cachedInputPer1M: 0.006,
    outputPer1M: 1.20,
  },
  'groq-gpt-oss-120b': {
    modelId: 'groq-gpt-oss-120b',
    tier: 'Tier 1 - Fast Router',
    provider: 'Groq',
    uncachedInputPer1M: 0.15,
    cachedInputPer1M: 0.075,
    outputPer1M: 0.60,
  },

  // Tier 2 (Primary Reasoning / Multimodal)
  'gemini-4-hydrogen': {
    modelId: 'gemini-4-hydrogen',
    tier: 'Tier 2 - Reasoning Engine',
    provider: 'Google Gemini',
    uncachedInputPer1M: 1.50,
    cachedInputPer1M: 0.075,
    outputPer1M: 7.50,
  },
  'claude-sonnet-5.5': {
    modelId: 'claude-sonnet-5.5',
    tier: 'Tier 2 - Reasoning Engine',
    provider: 'Anthropic',
    uncachedInputPer1M: 2.00,
    cachedInputPer1M: 0.10,
    outputPer1M: 10.00,
  },

  // Tier 3 (Failover Backup)
  'gpt-6.2-sol': {
    modelId: 'gpt-6.2-sol',
    tier: 'Tier 3 - Failover Backup',
    provider: 'OpenAI',
    uncachedInputPer1M: 2.00,
    cachedInputPer1M: 0.10,
    outputPer1M: 10.00,
  },
  'deepseek-v4-pro': {
    modelId: 'deepseek-v4-pro',
    tier: 'Tier 3 - Failover Backup',
    provider: 'DeepSeek',
    uncachedInputPer1M: 1.32,
    cachedInputPer1M: 0.044,
    outputPer1M: 3.96,
  },

  // Illustrative Comparison Baseline (assumed list prices for hypothetical flagship comparison)
  'flagship-baseline': {
    modelId: 'flagship-baseline',
    tier: 'Comparison Baseline',
    provider: 'Hypothetical Flagship Baseline (Illustrative)',
    uncachedInputPer1M: 8.00,
    cachedInputPer1M: 8.00,
    outputPer1M: 40.00,
  },
};

const UNKNOWN_ZERO_PRICING: ModelPricingEntry = {
  modelId: 'unknown',
  tier: 'Tier 1 - Fast Router',
  provider: 'Unknown',
  uncachedInputPer1M: 0,
  cachedInputPer1M: 0,
  outputPer1M: 0,
};

export function resolveModelPricing(modelId: string): ModelPricingEntry {
  const key = modelId.trim().toLowerCase();
  if (!key || key === 'deterministic-template' || key === 'unavailable') {
    return { ...UNKNOWN_ZERO_PRICING, modelId };
  }
  if (AI_PRICING_TABLE[key]) return AI_PRICING_TABLE[key];

  // Runtime aliases when deployed Edge Functions run live vendor model IDs
  if (key.includes('gemini')) return AI_PRICING_TABLE['gemini-4-hydrogen'];
  if (key.includes('claude') && key.includes('sonnet')) return AI_PRICING_TABLE['claude-sonnet-5.5'];
  if (key.includes('claude') && key.includes('haiku')) return AI_PRICING_TABLE['claude-haiku-5.5'];
  if (key.includes('deepseek') && key.includes('pro')) return AI_PRICING_TABLE['deepseek-v4-pro'];
  if (key.includes('deepseek')) return AI_PRICING_TABLE['deepseek-v4.1-flash'];
  if (key.includes('gpt-oss') || key.includes('llama') || key.includes('groq')) {
    return AI_PRICING_TABLE['groq-gpt-oss-120b'];
  }
  if (key.includes('sol')) return AI_PRICING_TABLE['gpt-6.2-sol'];
  return { ...UNKNOWN_ZERO_PRICING, modelId };
}

export interface NormalizedUsage {
  uncachedInputTokens: number;
  cachedTokens: number;
  totalPromptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  billableOutputTokens: number;
  totalTokens: number;
  isEstimated: boolean;
  upstreamCostUsd?: number;
}

export interface UsageFallbackChars {
  inputChars?: number;
  outputChars?: number;
}

interface RawGeminiUsageMetadata {
  promptTokenCount?: number;
  cachedContentTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
}

interface RawOpenAIUsage {
  prompt_tokens?: number;
  input_tokens?: number;
  completion_tokens?: number;
  output_tokens?: number;
  cost?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  input_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
  output_tokens_details?: { thinking_tokens?: number };
}

/**
 * Parses Gemini (`usageMetadata`) or OpenAI-compatible (`usage`) token payloads
 * without double-counting cached tokens. Falls back to `Math.ceil(chars / 4)`
 * with `isEstimated: true` when usage metadata is omitted.
 */
export function normalizeUsage(
  rawResponse: unknown,
  fallback?: UsageFallbackChars
): NormalizedUsage {
  const raw = (rawResponse ?? {}) as {
    usageMetadata?: RawGeminiUsageMetadata;
    usage?: RawOpenAIUsage;
  } & RawGeminiUsageMetadata &
    RawOpenAIUsage;

  const geminiMeta: RawGeminiUsageMetadata | undefined =
    raw.usageMetadata ??
    (raw.promptTokenCount !== undefined || raw.candidatesTokenCount !== undefined ? raw : undefined);

  if (
    geminiMeta &&
    (geminiMeta.promptTokenCount !== undefined ||
      geminiMeta.candidatesTokenCount !== undefined ||
      geminiMeta.cachedContentTokenCount !== undefined ||
      geminiMeta.thoughtsTokenCount !== undefined)
  ) {
    const totalPromptTokens = Math.max(0, Number(geminiMeta.promptTokenCount ?? 0));
    const cachedTokens = Math.max(0, Math.min(totalPromptTokens, Number(geminiMeta.cachedContentTokenCount ?? 0)));
    const uncachedInputTokens = Math.max(0, totalPromptTokens - cachedTokens);
    const thinkingTokens = Math.max(0, Number(geminiMeta.thoughtsTokenCount ?? 0));
    const outputTokens = Math.max(0, Number(geminiMeta.candidatesTokenCount ?? 0));
    const billableOutputTokens = outputTokens + thinkingTokens;

    return {
      uncachedInputTokens,
      cachedTokens,
      totalPromptTokens,
      outputTokens,
      thinkingTokens,
      billableOutputTokens,
      totalTokens: totalPromptTokens + billableOutputTokens,
      isEstimated: false,
    };
  }

  const openaiUsage: RawOpenAIUsage | undefined =
    raw.usage ??
    (raw.prompt_tokens !== undefined ||
    raw.input_tokens !== undefined ||
    raw.completion_tokens !== undefined ||
    raw.output_tokens !== undefined
      ? raw
      : undefined);

  if (openaiUsage) {
    const totalPromptTokens = Math.max(
      0,
      Number(openaiUsage.prompt_tokens ?? openaiUsage.input_tokens ?? 0)
    );
    const cachedTokens = Math.max(
      0,
      Math.min(
        totalPromptTokens,
        Number(
          openaiUsage.prompt_tokens_details?.cached_tokens ??
            openaiUsage.input_tokens_details?.cached_tokens ??
            0
        )
      )
    );
    const uncachedInputTokens = Math.max(0, totalPromptTokens - cachedTokens);
    const thinkingTokens = Math.max(
      0,
      Number(
        openaiUsage.completion_tokens_details?.reasoning_tokens ??
          openaiUsage.output_tokens_details?.thinking_tokens ??
          0
      )
    );
    const outputTokens = Math.max(
      0,
      Number(openaiUsage.completion_tokens ?? openaiUsage.output_tokens ?? 0)
    );
    const billableOutputTokens = outputTokens;
    const upstreamCostUsd =
      typeof openaiUsage.cost === 'number' && Number.isFinite(openaiUsage.cost)
        ? Math.max(0, openaiUsage.cost)
        : undefined;

    return {
      uncachedInputTokens,
      cachedTokens,
      totalPromptTokens,
      outputTokens,
      thinkingTokens,
      billableOutputTokens,
      totalTokens: totalPromptTokens + billableOutputTokens,
      isEstimated: false,
      upstreamCostUsd,
    };
  }

  // Graceful estimation fallback
  const estInput = Math.ceil(Math.max(0, fallback?.inputChars ?? 0) / 4);
  const estOutput = Math.ceil(Math.max(0, fallback?.outputChars ?? 0) / 4);

  return {
    uncachedInputTokens: estInput,
    cachedTokens: 0,
    totalPromptTokens: estInput,
    outputTokens: estOutput,
    thinkingTokens: 0,
    billableOutputTokens: estOutput,
    totalTokens: estInput + estOutput,
    isEstimated: true,
  };
}

export interface CostBreakdown {
  actualCostUsd: number;
  actualCostFormatted: string;
  naiveBaselineCostUsd: number;
  savingsPercent: number;
  cacheHitRatePercent: number;
}

export function calculateCallCost(modelId: string, normalizedUsage: NormalizedUsage): CostBreakdown {
  const pricing = resolveModelPricing(modelId);
  const baseline = AI_PRICING_TABLE['flagship-baseline'];

  const computedCostUsd =
    (normalizedUsage.uncachedInputTokens * pricing.uncachedInputPer1M +
      normalizedUsage.cachedTokens * pricing.cachedInputPer1M +
      normalizedUsage.billableOutputTokens * pricing.outputPer1M) /
    1_000_000;

  const actualCostUsd =
    normalizedUsage.upstreamCostUsd !== undefined ? normalizedUsage.upstreamCostUsd : computedCostUsd;

  const naiveBaselineCostUsd =
    (normalizedUsage.totalPromptTokens * baseline.uncachedInputPer1M +
      normalizedUsage.billableOutputTokens * baseline.outputPer1M) /
    1_000_000;

  const savingsPercent =
    naiveBaselineCostUsd > 0
      ? ((naiveBaselineCostUsd - actualCostUsd) / naiveBaselineCostUsd) * 100
      : 0;

  const cacheHitRatePercent =
    normalizedUsage.totalPromptTokens > 0
      ? (normalizedUsage.cachedTokens / normalizedUsage.totalPromptTokens) * 100
      : 0;

  return {
    actualCostUsd,
    actualCostFormatted: `$${actualCostUsd.toFixed(6)}`,
    naiveBaselineCostUsd,
    savingsPercent,
    cacheHitRatePercent,
  };
}
