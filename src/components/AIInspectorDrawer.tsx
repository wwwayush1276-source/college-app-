import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useAITelemetry, type AITelemetryLog } from '../context/AITelemetryContext';
import { BASELINE_COMPARISON_LABEL, type AICallStatus, type AITier } from '../lib/aiTelemetry';
import { useFocusTrap } from '../lib/useFocusTrap';
import { Toast, type ToastState } from './Toast';

function tierBadgeClasses(tier: AITier): string {
  switch (tier) {
    case 'Tier 1 - Fast Router':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    case 'Tier 2 - Reasoning Engine':
      return 'bg-blue-500/15 text-blue-300 border-blue-500/35';
    case 'Tier 3 - Failover Backup':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  }
}

function statusBadgeClasses(status: AICallStatus): string {
  switch (status) {
    case 'Primary OK':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'Failover Triggered':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/45';
    case 'Schema Repaired':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
    case 'Error':
      return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
}

const TimelineCard: React.FC<{ log: AITelemetryLog }> = ({ log }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-slate-100">{log.featureName}</span>
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${tierBadgeClasses(
              log.tier
            )}`}
          >
            {log.tier}
          </span>
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${statusBadgeClasses(
              log.status
            )}`}
          >
            {log.status}
          </span>
          {log.tokens.isEstimated && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-slate-600 bg-slate-800 text-slate-300">
              Estimated
            </span>
          )}
        </div>

        <span className="text-[10px] font-mono text-slate-400 shrink-0">
          {new Date(log.timestamp).toLocaleTimeString()}
        </span>
      </div>

      {/* One-line telemetry strip */}
      <div className="text-[11px] font-mono text-slate-300 bg-slate-950/80 border border-slate-800/80 rounded-lg px-2.5 py-1.5 overflow-x-auto whitespace-nowrap">
        <span className="text-indigo-300 font-semibold">{log.modelId}</span>
        <span className="text-slate-600 mx-1.5">|</span>
        <span>{log.latencyMs}ms</span>
        <span className="text-slate-600 mx-1.5">|</span>
        <span>
          {log.tokens.uncachedInput} / {log.tokens.cached} / {log.tokens.output}
          {log.tokens.thinking > 0 ? ` (+${log.tokens.thinking} think)` : ''}
          {log.tokens.isEstimated ? ' (estimated)' : ''}
        </span>
        <span className="text-slate-600 mx-1.5">|</span>
        <span>{log.cacheHitRatePercent.toFixed(1)}% hit</span>
        <span className="text-slate-600 mx-1.5">|</span>
        <span className="text-emerald-300 font-semibold">{log.costFormatted}</span>
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
      >
        {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        {expanded ? 'Hide routing & grounded payload' : 'Inspect routing, RAG context & JSON'}
      </button>

      {expanded && (
        <div className="space-y-2 pt-1 border-t border-slate-800/80 text-[11px]">
          <div className="grid sm:grid-cols-2 gap-2">
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px]">Provider</span>
              <div className="text-slate-200 font-medium">{log.provider}</div>
            </div>
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px]">
                {BASELINE_COMPARISON_LABEL}
              </span>
              <div className="text-emerald-300 font-mono">
                {log.savingsPercent.toFixed(1)}% (assumed baseline ${log.naiveCostUsd.toFixed(6)})
              </div>
            </div>
          </div>

          {log.routingReason && (
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px]">Routing Reason</span>
              <div className="text-slate-300 mt-0.5">{log.routingReason}</div>
            </div>
          )}

          {log.failoverReason && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-amber-200">
              <span className="font-semibold">Failover / Error Note: </span>
              {log.failoverReason}
            </div>
          )}

          <div>
            <span className="text-slate-500 uppercase tracking-wider text-[10px]">
              Grounded Supabase / RAG Context
            </span>
            <div className="text-slate-300 mt-0.5 font-mono text-[10px] bg-slate-950/70 border border-slate-800 rounded-lg p-2">
              {log.groundedContextSummary}
            </div>
          </div>

          {log.structuredOutput !== undefined && (
            <div>
              <span className="text-slate-500 uppercase tracking-wider text-[10px]">
                Validated Structured Output
              </span>
              <pre className="mt-0.5 font-mono text-[10px] text-sky-200 bg-slate-950/70 border border-slate-800 rounded-lg p-2 overflow-x-auto max-h-40">
                {JSON.stringify(log.structuredOutput, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AIInspectorTrigger: React.FC<{
  variant?: 'default' | 'header-pill';
  compact?: boolean;
}> = ({ variant = 'default', compact = false }) => {
  const { logs, simulateFailover, toggleDrawer } = useAITelemetry();

  return (
    <button
      type="button"
      onClick={toggleDrawer}
      title="Open Judge Mode AI Telemetry Inspector"
      className={
        variant === 'header-pill'
          ? 'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg cos-header-pill hover:opacity-90 transition cursor-pointer whitespace-nowrap'
          : 'inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl cos-surface-muted border cos-border cos-text hover:opacity-90 transition cursor-pointer whitespace-nowrap'
      }
    >
      <Cpu className={`h-3.5 w-3.5 shrink-0 ${variant === 'header-pill' ? '' : 'cos-primary-text'}`} />
      <span className={compact ? 'hidden sm:inline' : ''}>AI Inspector</span>
      {simulateFailover && (
        <span
          className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0"
          title="Primary failover simulation enabled"
        />
      )}
      {logs.length > 0 && (
        <span
          className={`px-1.5 py-0.5 rounded-full font-mono text-[10px] leading-none ${
            variant === 'header-pill'
              ? 'bg-white/20 text-current'
              : 'cos-primary-bg'
          }`}
        >
          {logs.length}
        </span>
      )}
    </button>
  );
};

export const AIInspectorDrawer: React.FC = () => {
  const {
    logs,
    kpis,
    judgeMode,
    setJudgeMode,
    simulateFailover,
    setSimulateFailover,
    drawerOpen,
    setDrawerOpen,
    clearLogs,
    exportLogsJson,
  } = useAITelemetry();
  const drawerRef = useRef<HTMLElement>(null);
  const [judgeToast, setJudgeToast] = useState<ToastState | null>(null);

  useFocusTrap(drawerOpen, drawerRef, () => setDrawerOpen(false));

  const toggleJudgeModeWithToast = useCallback(() => {
    const next = !judgeMode;
    setJudgeMode(next);
    setJudgeToast({
      message: next ? 'Judge Mode on' : 'Judge Mode off',
      tone: 'success',
    });
  }, [judgeMode, setJudgeMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleJudgeModeWithToast();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleJudgeModeWithToast]);

  return (
    <>
      {drawerOpen && (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="AI Telemetry Inspector">
      <div
        className="fixed inset-0 bg-black/55"
        onClick={() => setDrawerOpen(false)}
      />

      <aside
        ref={drawerRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-2xl h-full bg-slate-950 text-slate-100 border-l border-slate-800 flex flex-col"
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <Activity className="h-4 w-4 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm tracking-tight flex items-center gap-2">
                <span>Judge Mode • AI Telemetry</span>
                <span className="hidden sm:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                  Ctrl+Shift+J
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 leading-snug">
                Multi-tier routing, cache hit telemetry &amp; failover verification
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close AI Inspector"
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Session KPI Strip */}
        <div className="p-4 border-b border-slate-800 bg-slate-900/50 space-y-3">
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">Total Calls</div>
              <div className="font-mono font-bold text-base text-slate-100 mt-0.5">
                {kpis.totalCalls}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">Avg Latency</div>
              <div className="font-mono font-bold text-base text-slate-100 mt-0.5">
                {kpis.avgLatencyMs}ms
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">Avg Cache Hit</div>
              <div className="font-mono font-bold text-base text-sky-300 mt-0.5">
                {kpis.avgCacheHitRatePercent.toFixed(1)}%
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-[11px]">
            <div className="font-mono text-slate-300">
              <span className="text-slate-500">Tokens (In/Cached/Out): </span>
              <span className="font-semibold text-slate-100">
                {kpis.totalUncachedInput.toLocaleString()} / {kpis.totalCached.toLocaleString()} /{' '}
                {kpis.totalOutput.toLocaleString()}
                {kpis.totalThinking > 0 ? ` (+${kpis.totalThinking.toLocaleString()} think)` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-slate-100">{kpis.totalCostFormatted}</span>
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 font-semibold text-[10px] cos-tabular">
                {kpis.totalSavingsPercent.toFixed(1)}% {BASELINE_COMPARISON_LABEL}
              </span>
            </div>
          </div>
        </div>

        {/* Demo Controls Bar */}
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={judgeMode}
                title="Toggle Judge Mode (Ctrl+Shift+J)"
                onClick={toggleJudgeModeWithToast}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                  judgeMode ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    judgeMode ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
              <span className="font-medium text-slate-200">Judge Mode</span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={simulateFailover}
                onClick={() => setSimulateFailover(!simulateFailover)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                  simulateFailover ? 'bg-amber-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    simulateFailover ? 'translate-x-4.5' : 'translate-x-1'
                  }`}
                />
              </button>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                <ShieldAlert
                  className={`h-3.5 w-3.5 ${simulateFailover ? 'text-amber-400' : 'text-slate-400'}`}
                />
                Simulate Primary Failover
              </span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportLogsJson}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export JSON
            </button>
            <button
              type="button"
              onClick={clearLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-rose-300 text-[11px] font-medium disabled:opacity-40 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear Logs
            </button>
          </div>
        </div>

        {/* Per-Call Timeline */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {logs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center space-y-2">
              <Cpu className="h-8 w-8 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-300">No AI calls captured yet</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Trigger <strong>Ask Campus</strong> in the Admin Student Directory or{' '}
                <strong>Attendance Advisory</strong> in the Student Portal to inspect live routing, token cache hits, and cost savings.
              </p>
            </div>
          ) : (
            logs.map((log) => <TimelineCard key={log.id} log={log} />)
          )}
        </div>
      </aside>
    </div>
      )}
      <Toast toast={judgeToast} onDismiss={() => setJudgeToast(null)} durationMs={2200} />
    </>
  );
};
