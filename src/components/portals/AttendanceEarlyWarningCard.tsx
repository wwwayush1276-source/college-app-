import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Languages,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  useAITelemetry,
  withAITelemetry,
  type TrackCallMeta,
  type TrackCallTelemetryOverride,
} from '../../context/AITelemetryContext';

export interface AttendanceProjectionRow {
  course_id: string;
  course_code: string;
  course_title: string;
  classes_held: number;
  classes_attended: number;
  current_pct: number;
  classes_remaining: number;
  classes_needed: number;
  can_miss: number;
  projected_pct_at_current_rate: number;
  projected_cross_date: string | null;
  risk_level: 'safe' | 'watch' | 'at_risk' | 'cannot_recover';
}

interface NudgeResponse {
  source: 'llm' | 'fallback';
  language: 'en' | 'hi';
  message: string;
  action_plan: string[];
  courses: AttendanceProjectionRow[];
  telemetry?: TrackCallTelemetryOverride;
}

const RISK_META: Record<
  AttendanceProjectionRow['risk_level'],
  { label: string; badgeClass: string; Icon: React.FC<{ className?: string }> }
> = {
  safe: { label: 'Safe', badgeClass: 'cos-badge-success', Icon: CheckCircle2 },
  watch: { label: 'Watch', badgeClass: 'cos-badge-warning', Icon: AlertCircle },
  at_risk: { label: 'At Risk', badgeClass: 'cos-badge-danger', Icon: AlertTriangle },
  cannot_recover: { label: 'Cannot Recover', badgeClass: 'cos-badge-danger', Icon: XCircle },
};

function formatDropDate(isoDate: string | null): string {
  if (!isoDate) return '—';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatGuidance(row: AttendanceProjectionRow): string {
  if (row.classes_remaining === 0) {
    return 'No classes left this term';
  }
  if (row.risk_level === 'cannot_recover') {
    return `Attend all ${row.classes_remaining} left (need ${row.classes_needed})`;
  }
  if (row.current_pct < 75 || row.risk_level === 'at_risk' || row.can_miss <= 0) {
    return `Attend the next ${row.classes_needed} ${row.classes_needed === 1 ? 'class' : 'classes'}`;
  }
  return `You can miss up to ${row.can_miss}`;
}

type InflightResult = { payload?: NudgeResponse; errMsg?: string };
const inflightNudgeMap = new Map<string, Promise<InflightResult>>();

type TrackAICallFn = <T>(
  meta: TrackCallMeta,
  asyncFn: (opts: { simulateFailover: boolean }) => Promise<T | ReturnType<typeof withAITelemetry<T>>>
) => Promise<T>;

async function invokeAttendanceNudge(
  lang: 'en' | 'hi',
  trackAICall: TrackAICallFn
): Promise<InflightResult> {
  try {
    const payload = await trackAICall<NudgeResponse>(
      {
        featureName: 'Attendance Early Warning Advisor',
        tier: 'Tier 2 - Reasoning Engine',
        provider: 'Google Gemini',
        modelId: 'gemini-4-hydrogen',
        routingReason: `Attendance projection advisory (${lang.toUpperCase()})`,
        groundedContextSummary: 'attendance_projection() RPC (zero-PII numeric stats)',
        fallbackChars: { inputChars: 420, outputChars: 240 },
      },
      async ({ simulateFailover }) => {
        const { data: projData } = await supabase.rpc('attendance_projection');
        const projRows = (projData as AttendanceProjectionRow[] | null) ?? [];
        const urgentCourses = [...projRows].slice(0, 3).map((c) => ({
          course_code: c.course_code,
          classes_held: c.classes_held,
          classes_attended: c.classes_attended,
          current_pct: c.current_pct,
          classes_remaining: c.classes_remaining,
          classes_needed: c.classes_needed,
          can_miss: c.can_miss,
          risk_level: c.risk_level,
        }));

        const targetLang = lang === 'hi' ? 'Hindi (Devanagari script)' : 'English';
        const systemPrompt = [
          `You are a kind, supportive university attendance advisor writing in ${targetLang}.`,
          'Given ONLY numeric attendance statistics per course_code, return strict JSON matching:',
          '{"message": string, "action_plan": string[]}',
          'Constraints:',
          '- "message" must be warm, encouraging, concise, and strictly under 400 characters.',
          '- "action_plan" must contain at most 3 short, practical bullet items.',
          '- Use only the exact numbers and course codes provided; do not invent names or figures.',
        ].join('\n');
        const prompt = JSON.stringify({ courses: urgentCourses });

        const { data, error } = await supabase.functions.invoke('ai-router', {
          body: {
            prompt,
            systemPrompt,
            tier: 'auto',
            simulateFailover,
          },
        });

        if (error || data?.error) {
          let msg = data?.error ?? error?.message ?? 'Unable to load attendance advice';
          const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } } | null)?.context;
          if (!data?.error && ctx && typeof ctx.json === 'function') {
            try {
              const parsed = await ctx.json();
              if (parsed?.error) msg = parsed.error;
            } catch {
              // ignore parse error
            }
          }
          throw new Error(msg);
        }

        const rawText = String(data?.text ?? '').trim();
        let message = rawText;
        let action_plan: string[] = [];
        let source: 'llm' | 'fallback' = 'llm';

        try {
          const parsed = JSON.parse(rawText) as { message?: string; action_plan?: string[] };
          if (typeof parsed.message === 'string' && parsed.message.trim()) {
            message = parsed.message.trim();
            action_plan = Array.isArray(parsed.action_plan)
              ? parsed.action_plan.filter((s): s is string => typeof s === 'string').slice(0, 3)
              : [];
          }
        } catch {
          if (!message) {
            source = 'fallback';
            message =
              lang === 'hi'
                ? 'आपकी उपस्थिति रिपोर्ट तैयार है। कृपया 75% बनाए रखने के लिए नियमित कक्षाएं लें।'
                : 'Your attendance projection is ready. Stay consistent to maintain 75%+ across your courses.';
          }
        }

        const result: NudgeResponse = {
          source,
          language: lang,
          message,
          action_plan,
          courses: projRows,
          telemetry: data?.telemetry as TrackCallTelemetryOverride | undefined,
        };
        return withAITelemetry(result, data?.telemetry as TrackCallTelemetryOverride | undefined);
      }
    );
    return { payload };
  } catch (err) {
    return { errMsg: err instanceof Error ? err.message : 'Unable to load attendance advice' };
  }
}

export const AttendanceEarlyWarningCard: React.FC = () => {
  const { trackAICall, simulateFailover } = useAITelemetry();
  const [rows, setRows] = useState<AttendanceProjectionRow[]>([]);
  const [loadingProj, setLoadingProj] = useState(true);
  const [projErr, setProjErr] = useState<string | null>(null);

  const [language, setLanguage] = useState<'en' | 'hi'>('en');
  const [nudgeCache, setNudgeCache] = useState<Partial<Record<'en' | 'hi', NudgeResponse>>>({});
  const [loadingNudge, setLoadingNudge] = useState(false);
  const [nudgeErr, setNudgeErr] = useState<string | null>(null);

  const loadProjection = useCallback(async () => {
    setLoadingProj(true);
    setProjErr(null);
    const { data, error } = await supabase.rpc('attendance_projection');
    setLoadingProj(false);
    if (error) {
      setProjErr(error.message);
      return;
    }
    setRows((data as AttendanceProjectionRow[]) ?? []);
  }, []);

  const fetchNudge = useCallback(
    async (lang: 'en' | 'hi', force = false) => {
      setLanguage(lang);
      if (!force && nudgeCache[lang]) {
        setNudgeErr(null);
        return;
      }

      setLoadingNudge(true);
      setNudgeErr(null);

      const cacheKey = `${lang}:${simulateFailover ? 'failover' : 'primary'}`;
      let pending = !force ? inflightNudgeMap.get(cacheKey) : undefined;
      if (!pending) {
        pending = invokeAttendanceNudge(lang, trackAICall).finally(() => {
          inflightNudgeMap.delete(cacheKey);
        });
        inflightNudgeMap.set(cacheKey, pending);
      }

      const result = await pending;
      setLoadingNudge(false);

      if (result.errMsg || !result.payload) {
        setNudgeErr(result.errMsg ?? 'Unable to load attendance advice');
        return;
      }

      setNudgeCache((prev) => ({ ...prev, [lang]: result.payload! }));
    },
    [nudgeCache, simulateFailover, trackAICall]
  );

  useEffect(() => {
    loadProjection();
    fetchNudge('en');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeNudge = nudgeCache[language];

  return (
    <div className="cos-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 cos-warning-text shrink-0" />
            Attendance Early Warning
          </h3>
          <p className="text-xs cos-text-muted mt-0.5">
            Semester 75% projection across your enrolled courses
          </p>
        </div>

        <div
          role="group"
          aria-label="Advice language"
          className="inline-flex rounded-xl border cos-border cos-surface-muted p-1 gap-1"
        >
          <button
            type="button"
            disabled={loadingNudge}
            onClick={() => fetchNudge('en')}
            aria-pressed={language === 'en'}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
              language === 'en' ? 'cos-primary-bg' : 'cos-text hover:opacity-80'
            }`}
          >
            <Languages className="h-3.5 w-3.5" />
            English
          </button>
          <button
            type="button"
            disabled={loadingNudge}
            onClick={() => fetchNudge('hi')}
            aria-pressed={language === 'hi'}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
              language === 'hi' ? 'cos-primary-bg' : 'cos-text hover:opacity-80'
            }`}
          >
            हिंदी
          </button>
        </div>
      </div>

      {projErr && (
        <div className="p-3 rounded-xl border cos-alert-danger text-xs">
          {projErr}
        </div>
      )}

      {loadingProj ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs cos-text-muted">
          <RefreshCw className="h-4 w-4 animate-spin cos-primary-text" />
          Calculating course projections…
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4 rounded-xl cos-surface-muted border cos-border text-xs cos-text-muted">
          No enrolled courses with attendance projections found yet.
        </div>
      ) : (
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full text-left text-xs border-collapse min-w-[440px]">
            <thead>
              <tr className="border-b cos-border cos-text-muted">
                <th className="py-2 pr-3 font-semibold">Course</th>
                <th className="py-2 px-2 font-semibold">Current</th>
                <th className="py-2 px-2 font-semibold">Risk</th>
                <th className="py-2 px-2 font-semibold">Action Needed</th>
                <th className="py-2 pl-2 font-semibold">Drops &lt;75%</th>
              </tr>
            </thead>
            <tbody className="divide-y cos-border">
              {rows.map((row) => {
                const risk = RISK_META[row.risk_level];
                const RiskIcon = risk.Icon;
                return (
                  <tr key={row.course_id}>
                    <td className="py-2.5 pr-3 align-top">
                      <div className="font-mono-code font-bold">{row.course_code}</div>
                      <div className="cos-text-muted text-[11px] line-clamp-1">{row.course_title}</div>
                    </td>
                    <td className="py-2.5 px-2 align-top font-mono-code font-semibold whitespace-nowrap">
                      {Number(row.current_pct).toFixed(1)}%
                      <div className="text-[10px] cos-text-muted font-normal">
                        {row.classes_attended}/{row.classes_held}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${risk.badgeClass}`}
                      >
                        <RiskIcon className="h-3 w-3 shrink-0" />
                        {risk.label}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 align-top font-medium">
                      {formatGuidance(row)}
                    </td>
                    <td className="py-2.5 pl-2 align-top whitespace-nowrap cos-text-muted">
                      {formatDropDate(row.projected_cross_date)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Advice / Nudge Section */}
      <div className="p-4 rounded-xl cos-surface-muted border cos-border space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold flex items-center gap-1.5 cos-primary-text">
            <Sparkles className="h-3.5 w-3.5" />
            {language === 'hi' ? 'उपस्थिति सलाह (Attendance Advice)' : 'Personalized Attendance Advice'}
          </span>
          <button
            type="button"
            disabled={loadingNudge}
            onClick={() => fetchNudge(language, true)}
            aria-label="Refresh attendance advice"
            className="min-h-[44px] px-3 py-1.5 rounded-lg border cos-border text-xs font-medium inline-flex items-center gap-1.5 hover:opacity-80 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loadingNudge ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loadingNudge ? (
          <div className="py-2 flex items-center gap-2 text-xs cos-text-muted">
            <RefreshCw className="h-3.5 w-3.5 animate-spin cos-primary-text" />
            Generating attendance guidance…
          </div>
        ) : nudgeErr ? (
          <div className="text-xs cos-danger-text">{nudgeErr}</div>
        ) : activeNudge ? (
          <div className="space-y-2">
            <p className="text-sm cos-text leading-relaxed">{activeNudge.message}</p>
            {activeNudge.action_plan.length > 0 && (
              <ul className="space-y-1 text-xs cos-text-muted list-disc pl-4">
                {activeNudge.action_plan.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
            {activeNudge.source === 'fallback' && (
              <div className="pt-1 text-[11px] cos-warning-text flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Using built-in template fallback from your database metrics (AI model unavailable).</span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs cos-text-muted">
            Select English or हिंदी above to load personalized guidance.
          </p>
        )}
      </div>
    </div>
  );
};
