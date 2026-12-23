import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  calculateCallCost,
  normalizeUsage,
  resolveModelPricing,
  type AICallStatus,
  type AITier,
  type UsageFallbackChars,
} from '../lib/aiTelemetry';

export interface AITelemetryLog {
  id: string;
  timestamp: string;
  featureName: string;
  tier: AITier;
  provider: string;
  modelId: string;
  status: AICallStatus;
  failoverReason?: string;
  latencyMs: number;
  tokens: {
    uncachedInput: number;
    cached: number;
    output: number;
    thinking: number;
    total: number;
    isEstimated: boolean;
  };
  cacheHitRatePercent: number;
  costUsd: number;
  costFormatted: string;
  naiveCostUsd: number;
  savingsPercent: number;
  routingReason?: string;
  groundedContextSummary: string;
  structuredOutput?: unknown;
}

export interface TrackCallMeta {
  featureName: string;
  tier?: AITier;
  provider?: string;
  modelId?: string;
  routingReason?: string;
  groundedContextSummary?: string;
  fallbackChars?: UsageFallbackChars;
}

export interface TrackCallTelemetryOverride {
  tier?: AITier;
  provider?: string;
  modelId?: string;
  status?: AICallStatus;
  failoverReason?: string;
  routingReason?: string;
  groundedContextSummary?: string;
  rawUsage?: unknown;
  fallbackChars?: UsageFallbackChars;
  structuredOutput?: unknown;
}

interface TaggedResult<T> {
  __cosTelemetryResult: true;
  result: T;
  telemetry?: TrackCallTelemetryOverride;
}

export function withAITelemetry<T>(
  result: T,
  telemetry?: TrackCallTelemetryOverride
): TaggedResult<T> {
  return { __cosTelemetryResult: true, result, telemetry };
}

function isTaggedResult<T>(val: unknown): val is TaggedResult<T> {
  return Boolean(
    val &&
      typeof val === 'object' &&
      '__cosTelemetryResult' in (val as Record<string, unknown>) &&
      (val as TaggedResult<T>).__cosTelemetryResult === true
  );
}

export interface SessionTelemetryKPIs {
  totalCalls: number;
  avgLatencyMs: number;
  avgCacheHitRatePercent: number;
  totalUncachedInput: number;
  totalCached: number;
  totalOutput: number;
  totalThinking: number;
  totalCostUsd: number;
  totalCostFormatted: string;
  totalNaiveCostUsd: number;
  totalSavingsPercent: number;
}

interface AITelemetryContextValue {
  logs: AITelemetryLog[];
  kpis: SessionTelemetryKPIs;
  judgeMode: boolean;
  setJudgeMode: (next: boolean) => void;
  simulateFailover: boolean;
  setSimulateFailover: (next: boolean) => void;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  clearLogs: () => void;
  exportLogsJson: () => void;
  trackAICall: <T>(
    meta: TrackCallMeta,
    asyncFn: (opts: { simulateFailover: boolean }) => Promise<T | TaggedResult<T>>
  ) => Promise<T>;
}

const LOGS_STORAGE_KEY = 'cos_ai_telemetry_logs_v1';
const FAILOVER_STORAGE_KEY = 'cos_ai_simulate_failover_v1';
const JUDGE_MODE_STORAGE_KEY = 'cos_judge_mode_v1';
const MAX_STORED_LOGS = 100;

function loadStoredLogs(): AITelemetryLog[] {
  try {
    const raw = sessionStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AITelemetryLog[]) : [];
  } catch {
    return [];
  }
}

function loadStoredFailover(): boolean {
  try {
    return sessionStorage.getItem(FAILOVER_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function loadStoredJudgeMode(): boolean {
  try {
    return localStorage.getItem(JUDGE_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

const AITelemetryContext = createContext<AITelemetryContextValue | undefined>(undefined);

export const AITelemetryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [logs, setLogs] = useState<AITelemetryLog[]>(loadStoredLogs);
  const [judgeMode, setJudgeModeState] = useState<boolean>(loadStoredJudgeMode);
  const [simulateFailover, setSimulateFailoverState] = useState<boolean>(loadStoredFailover);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(logs.slice(0, MAX_STORED_LOGS)));
    } catch {
      // ignore sessionStorage quota errors
    }
  }, [logs]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === JUDGE_MODE_STORAGE_KEY) {
        setJudgeModeState(e.newValue === 'true');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setJudgeMode = useCallback((next: boolean) => {
    setJudgeModeState(next);
    try {
      localStorage.setItem(JUDGE_MODE_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  }, []);

  const setSimulateFailover = useCallback((next: boolean) => {
    setSimulateFailoverState(next);
    try {
      sessionStorage.setItem(FAILOVER_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  }, []);

  const toggleDrawer = useCallback(() => {
    setDrawerOpen((prev) => !prev);
  }, []);

  const clearLogs = useCallback(() => {
    setLogs([]);
    try {
      sessionStorage.removeItem(LOGS_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const exportLogsJson = useCallback(() => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), logs }, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusos-ai-telemetry-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [logs]);

  const trackAICall = useCallback(
    async <T,>(
      meta: TrackCallMeta,
      asyncFn: (opts: { simulateFailover: boolean }) => Promise<T | TaggedResult<T>>
    ): Promise<T> => {
      const t0 = performance.now();
      const failoverActive = simulateFailover;

      try {
        const rawReturn = await asyncFn({ simulateFailover: failoverActive });
        const latencyMs = Math.max(1, Math.round(performance.now() - t0));

        const tagged = isTaggedResult<T>(rawReturn);
        const finalResult = tagged ? rawReturn.result : rawReturn;
        const ov = tagged ? rawReturn.telemetry : undefined;

        const effectiveModelId = ov?.modelId ?? meta.modelId ?? 'unavailable';
        const pricing = resolveModelPricing(effectiveModelId);

        const effectiveTier: AITier =
          ov?.tier ??
          meta.tier ??
          (pricing.tier === 'Comparison Baseline' ? 'Tier 1 - Fast Router' : pricing.tier);

        const effectiveProvider = ov?.provider ?? meta.provider ?? 'unavailable';
        const effectiveStatus: AICallStatus = ov?.status ?? 'Primary OK';

        const normalized = normalizeUsage(
          ov?.rawUsage,
          ov?.fallbackChars ?? meta.fallbackChars
        );
        const cost = calculateCallCost(effectiveModelId, normalized);

        const entry: AITelemetryLog = {
          id:
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `ai-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: new Date().toISOString(),
          featureName: meta.featureName,
          tier: effectiveTier,
          provider: effectiveProvider,
          modelId: effectiveModelId,
          status: effectiveStatus,
          failoverReason: ov?.failoverReason,
          latencyMs,
          tokens: {
            uncachedInput: normalized.uncachedInputTokens,
            cached: normalized.cachedTokens,
            output: normalized.outputTokens,
            thinking: normalized.thinkingTokens,
            total: normalized.totalTokens,
            isEstimated: normalized.isEstimated,
          },
          cacheHitRatePercent: cost.cacheHitRatePercent,
          costUsd: cost.actualCostUsd,
          costFormatted: cost.actualCostFormatted,
          naiveCostUsd: cost.naiveBaselineCostUsd,
          savingsPercent: cost.savingsPercent,
          routingReason: ov?.routingReason ?? meta.routingReason,
          groundedContextSummary:
            ov?.groundedContextSummary ??
            meta.groundedContextSummary ??
            'RLS-scoped database context',
          structuredOutput: ov?.structuredOutput,
        };

        setLogs((prev) => [entry, ...prev].slice(0, MAX_STORED_LOGS));
        return finalResult;
      } catch (err) {
        const latencyMs = Math.max(1, Math.round(performance.now() - t0));
        const normalized = normalizeUsage(undefined, meta.fallbackChars);
        const modelId = meta.modelId ?? 'unavailable';
        const cost = calculateCallCost(modelId, normalized);

        const errorEntry: AITelemetryLog = {
          id:
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `ai-err-${Date.now()}`,
          timestamp: new Date().toISOString(),
          featureName: meta.featureName,
          tier: meta.tier ?? 'Tier 3 - Failover Backup',
          provider: meta.provider ?? 'unavailable',
          modelId,
          status: 'Error',
          failoverReason: err instanceof Error ? err.message : 'AI invocation failed',
          latencyMs,
          tokens: {
            uncachedInput: normalized.uncachedInputTokens,
            cached: normalized.cachedTokens,
            output: normalized.outputTokens,
            thinking: normalized.thinkingTokens,
            total: normalized.totalTokens,
            isEstimated: normalized.isEstimated,
          },
          cacheHitRatePercent: cost.cacheHitRatePercent,
          costUsd: cost.actualCostUsd,
          costFormatted: cost.actualCostFormatted,
          naiveCostUsd: cost.naiveBaselineCostUsd,
          savingsPercent: cost.savingsPercent,
          routingReason: meta.routingReason,
          groundedContextSummary:
            meta.groundedContextSummary ?? 'Invocation failed before structured result returned',
        };

        setLogs((prev) => [errorEntry, ...prev].slice(0, MAX_STORED_LOGS));
        throw err;
      }
    },
    [simulateFailover]
  );

  const kpis = useMemo<SessionTelemetryKPIs>(() => {
    const totalCalls = logs.length;
    if (totalCalls === 0) {
      return {
        totalCalls: 0,
        avgLatencyMs: 0,
        avgCacheHitRatePercent: 0,
        totalUncachedInput: 0,
        totalCached: 0,
        totalOutput: 0,
        totalThinking: 0,
        totalCostUsd: 0,
        totalCostFormatted: '$0.000000',
        totalNaiveCostUsd: 0,
        totalSavingsPercent: 0,
      };
    }

    let latencySum = 0;
    let cacheRateSum = 0;
    let uncachedSum = 0;
    let cachedSum = 0;
    let outputSum = 0;
    let thinkingSum = 0;
    let costSum = 0;
    let naiveSum = 0;

    for (const log of logs) {
      latencySum += log.latencyMs;
      cacheRateSum += log.cacheHitRatePercent;
      uncachedSum += log.tokens.uncachedInput;
      cachedSum += log.tokens.cached;
      outputSum += log.tokens.output;
      thinkingSum += log.tokens.thinking;
      costSum += log.costUsd;
      naiveSum += log.naiveCostUsd;
    }

    const totalSavingsPercent =
      naiveSum > 0 ? ((naiveSum - costSum) / naiveSum) * 100 : 0;

    return {
      totalCalls,
      avgLatencyMs: Math.round(latencySum / totalCalls),
      avgCacheHitRatePercent: cacheRateSum / totalCalls,
      totalUncachedInput: uncachedSum,
      totalCached: cachedSum,
      totalOutput: outputSum,
      totalThinking: thinkingSum,
      totalCostUsd: costSum,
      totalCostFormatted: `$${costSum.toFixed(6)}`,
      totalNaiveCostUsd: naiveSum,
      totalSavingsPercent,
    };
  }, [logs]);

  return (
    <AITelemetryContext.Provider
      value={{
        logs,
        kpis,
        judgeMode,
        setJudgeMode,
        simulateFailover,
        setSimulateFailover,
        drawerOpen,
        setDrawerOpen,
        toggleDrawer,
        clearLogs,
        exportLogsJson,
        trackAICall,
      }}
    >
      {children}
    </AITelemetryContext.Provider>
  );
};

export function useAITelemetry(): AITelemetryContextValue {
  const ctx = useContext(AITelemetryContext);
  if (!ctx) throw new Error('useAITelemetry must be used inside AITelemetryProvider');
  return ctx;
}
