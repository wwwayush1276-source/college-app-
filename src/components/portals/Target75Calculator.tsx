import React, { useEffect, useState } from 'react';
import { Calculator, CheckCircle2, AlertTriangle } from 'lucide-react';

export const Target75Calculator: React.FC<{
  initialPct?: number | null;
}> = ({ initialPct }) => {
  const [totalClasses, setTotalClasses] = useState(40);
  const [attendedClasses, setAttendedClasses] = useState(38);

  useEffect(() => {
    if (typeof initialPct === 'number' && Number.isFinite(initialPct)) {
      const total = 40;
      setTotalClasses(total);
      setAttendedClasses(Math.min(total, Math.max(0, Math.round((initialPct / 100) * total))));
    }
  }, [initialPct]);

  const safeTotal = Math.max(1, totalClasses);
  const safeAttended = Math.min(safeTotal, Math.max(0, attendedClasses));
  const currentPct = (safeAttended / safeTotal) * 100;
  const onTrack = currentPct >= 75;

  const classesNeeded = onTrack
    ? 0
    : Math.max(1, Math.ceil((0.75 * safeTotal - safeAttended) / 0.25));
  const safeSkipBuffer = onTrack
    ? Math.max(0, Math.floor((safeAttended - 0.75 * safeTotal) / 0.75))
    : 0;

  return (
    <div className="cos-card p-5 space-y-4" data-testid="target-75-calculator">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <Calculator className="h-4 w-4 cos-primary-text" /> 75% Attendance Target Calculator
          </h2>
          <p className="text-xs cos-text-muted">
            Simulate upcoming lectures to stay compliant with minimum 75% institutional attendance
          </p>
        </div>
        <span
          className={`px-3 py-1 rounded-full text-xs font-bold font-mono-code ${
            onTrack ? 'cos-badge-success' : 'cos-badge-danger'
          }`}
        >
          {currentPct.toFixed(1)}%
        </span>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <label className="space-y-1 text-xs">
          <span className="font-semibold">Classes Attended</span>
          <input
            type="number"
            min={0}
            max={safeTotal}
            value={safeAttended}
            onChange={(e) => setAttendedClasses(Math.max(0, Number(e.target.value)))}
            className="w-full px-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text font-mono-code text-sm"
          />
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-semibold">Total Classes Conducted</span>
          <input
            type="number"
            min={1}
            max={500}
            value={safeTotal}
            onChange={(e) => setTotalClasses(Math.max(1, Number(e.target.value)))}
            className="w-full px-3 py-2 rounded-xl border cos-border cos-surface-muted cos-text font-mono-code text-sm"
          />
        </label>
      </div>

      {/* Progress bar using CSS theme variables */}
      <div className="w-full h-2.5 rounded-full cos-surface-muted overflow-hidden border cos-border">
        <div
          className="h-full transition-all duration-300"
          style={{
            width: `${Math.min(100, currentPct)}%`,
            backgroundColor: onTrack ? 'var(--cos-success)' : 'var(--cos-danger)',
          }}
        />
      </div>

      <div
        className={`p-3.5 rounded-xl border text-xs font-medium flex items-start gap-2 ${
          onTrack ? 'cos-alert-success' : 'cos-alert-warning'
        }`}
      >
        {onTrack ? (
          <>
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              On track! You can miss up to <strong>{safeSkipBuffer}</strong> upcoming{' '}
              {safeSkipBuffer === 1 ? 'class' : 'classes'} and remain ≥ 75%.
            </span>
          </>
        ) : (
          <>
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Below 75% threshold. Attend <strong>{classesNeeded}</strong> consecutive{' '}
              {classesNeeded === 1 ? 'class' : 'classes'} without missing to reach 75.0%.
            </span>
          </>
        )}
      </div>
    </div>
  );
};
