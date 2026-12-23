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

function buildLocalAttendanceFallback(
  courses: {
    course_code: string;
    classes_held: number;
    classes_attended: number;
    current_pct: number;
    classes_remaining: number;
    classes_needed: number;
    can_miss: number;
    risk_level: AttendanceProjectionRow['risk_level'];
  }[],
  language: 'en' | 'hi'
): { message: string; action_plan: string[] } {
  if (courses.length === 0) {
    return language === 'hi'
      ? { message: 'अभी आपकी किसी भी विषय में उपस्थिति चेतावनी नहीं है।', action_plan: [] }
      : { message: 'No enrolled courses found for attendance projection yet.', action_plan: [] };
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
  } else if (top.risk_level === 'cannot_recover') {
    message = `Heads up: ${top.course_code} is at ${top.current_pct}% (${top.classes_attended}/${top.classes_held}) with ${top.classes_remaining} classes left. Please speak with your faculty advisor soon.`;
  } else if (top.risk_level === 'at_risk' || top.risk_level === 'watch') {
    message = `Attendance reminder: ${top.course_code} is at ${top.current_pct}% (${top.classes_attended}/${top.classes_held}). Attend at least ${top.classes_needed} of ${top.classes_remaining} remaining classes to finish at 75%+.`;
  } else {
    message = `Great work! ${top.course_code} is safely at ${top.current_pct}%. You can miss up to ${Math.max(0, top.can_miss)} of ${top.classes_remaining} remaining classes.`;
  }

  const action_plan = courses.slice(0, 3).map((c) => {
    if (language === 'hi') {
      return c.risk_level === 'cannot_recover'
        ? `${c.course_code}: ${c.current_pct}% — शिक्षक/विभाग से मार्गदर्शन हेतु मिलें।`
        : `${c.course_code}: शेष ${c.classes_remaining} में से ${c.classes_needed} कक्षाएं लें (वर्तमान ${c.current_pct}%)।`;
    }
    return c.risk_level === 'cannot_recover'
      ? `${c.course_code}: Currently ${c.current_pct}% — meet your faculty advisor regarding recovery options.`
      : `${c.course_code}: Attend ${c.classes_needed} of ${c.classes_remaining} remaining classes (buffer: ${Math.max(0, c.can_miss)}).`;
  });
  return { message, action_plan };
}

async function invokeAttendanceNudge(
  lang: 'en' | 'hi',
  trackAICall: TrackAICallFn
): Promise<InflightResult> {
  try {
    const payload = await trackAICall<NudgeResponse>(
      {
        featureName: 'Attendance Early Warning Advisor',
        routingReason: `Attendance projection advisory (${lang.toUpperCase()})`,
        groundedContextSummary: 'attendance_projection() RPC (zero-PII numeric stats)',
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

        const { data, error } = await supabase.functions.invoke('ai-router', {
          body: {
            feature: 'attendance_nudge',
            language: lang,
            payload: urgentCourses,
            simulateFailover,
          },
        });

        const fallback = buildLocalAttendanceFallback(urgentCourses, lang);
        if (error || data?.error || !data?.text) {
          const fallbackTelemetry: TrackCallTelemetryOverride = {
            tier: 'Tier 3 - Failover Backup',
            provider: 'Client Fallback Template',
            modelId: 'deterministic-template',
            status: 'Failover Triggered',
            failoverReason: data?.error ?? error?.message ?? 'ai-router unavailable',
            fallbackChars: { inputChars: JSON.stringify(urgentCourses).length, outputChars: fallback.message.length },
          };
          return withAITelemetry<NudgeResponse>(
            {
              source: 'fallback',
              language: lang,
              message: fallback.message,
              action_plan: fallback.action_plan,
              courses: projRows,
              telemetry: fallbackTelemetry,
            },
            fallbackTelemetry
          );
        }

        const rawText = String(data.text).trim();
        let message = fallback.message;
        let action_plan = fallback.action_plan;
        let source: 'llm' | 'fallback' = data.source === 'fallback' ? 'fallback' : 'llm';

        try {
          const parsed = JSON.parse(rawText) as { message?: string; action_plan?: string[] };
          if (typeof parsed.message === 'string' && parsed.message.trim()) {
            message = parsed.message.trim();
            action_plan = Array.isArray(parsed.action_plan)
              ? parsed.action_plan.filter((s): s is string => typeof s === 'string').slice(0, 3)
              : [];
          } else {
            source = 'fallback';
          }
        } catch {
          if (rawText) {
            message = rawText;
          } else {
            source = 'fallback';
          }
        }

        const telemetry = data.telemetry as TrackCallTelemetryOverride | undefined;
        const result: NudgeResponse = {
          source,
          language: lang,
          message,
          action_plan,
          courses: projRows,
          telemetry,
        };
        return withAITelemetry(result, telemetry);
      }
    );
    return { payload };
  } catch (err) {
    const fallback = buildLocalAttendanceFallback([], lang);
    return {
      payload: {
        source: 'fallback',
        language: lang,
        message: err instanceof Error ? `${fallback.message}` : fallback.message,
        action_plan: fallback.action_plan,
        courses: [],
      },
    };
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
