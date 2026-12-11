import React, { useMemo, useState } from 'react';
import { Maximize2, QrCode, ShieldCheck, X } from 'lucide-react';
import type { StudentRecord, TenantBranding } from '../types/domain';
import { BrandMark } from './BrandMark';

/**
 * Generates a deterministic 21x21 QR-style SVG matrix with standard finder squares
 * for offline-safe, zero-external-request rendering inside the student portal.
 */
function buildQrMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCore;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder =
        (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
      if (inFinder) continue;
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash >>> 0) % 2 === 0;
    }
  }

  return grid;
}

export const DigitalQrIdCard: React.FC<{
  tenant: TenantBranding;
  student: StudentRecord;
}> = ({ tenant, student }) => {
  const [expanded, setExpanded] = useState(false);
  const payload = `campusos://${tenant.slug}/verify/${student.roll_number}`;
  const matrix = useMemo(() => buildQrMatrix(payload), [payload]);

  const renderCard = (compact: boolean) => (
    <div
      className={`cos-card overflow-hidden border ${compact ? 'p-5' : 'p-6 max-w-sm w-full'}`}
      data-testid="digital-qr-id-card"
    >
      {/* Card Header */}
      <div
        className="rounded-xl p-4 flex items-center justify-between gap-3 mb-4"
        style={{
          background: `linear-gradient(135deg, ${tenant.palette.primary}, ${tenant.palette.secondary})`,
          color: '#ffffff',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <BrandMark tenant={tenant} size="sm" />
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-widest opacity-85 font-semibold">
              Digital Student ID
            </div>
            <div className="font-display font-bold text-sm truncate text-white">{tenant.short_name}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/25 text-white shrink-0">
          <ShieldCheck className="h-3 w-3" /> Verified
        </span>
      </div>

      {/* Body */}
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div
          className="p-2.5 rounded-xl border cos-border shrink-0"
          style={{ backgroundColor: '#ffffff' }}
          aria-label={`QR Code for ${student.roll_number}`}
        >
          <svg
            viewBox="0 0 21 21"
            className={compact ? 'w-24 h-24' : 'w-36 h-36'}
            shapeRendering="crispEdges"
          >
            {matrix.map((row, r) =>
              row.map((on, c) =>
                on ? (
                  <rect
                    key={`${r}-${c}`}
                    x={c}
                    y={r}
                    width={1}
                    height={1}
                    fill={tenant.palette.primary}
                  />
                ) : null
              )
            )}
          </svg>
        </div>

        <div className="flex-1 min-w-0 w-full space-y-1.5 text-center sm:text-left">
          <div className="font-display font-bold text-base truncate">{student.full_name}</div>
          <div className="font-mono-code text-xs cos-primary-text font-semibold">{student.roll_number}</div>
          <div className="text-xs cos-text-muted truncate">{student.branch}</div>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1 text-[11px]">
            <span className="px-2 py-0.5 rounded-md cos-surface-muted border cos-border font-mono-code">
              Sem {student.semester}
            </span>
            <span className="px-2 py-0.5 rounded-md cos-badge-success font-semibold capitalize">
              {student.status}
            </span>
          </div>
        </div>
      </div>

      {compact && (
        <div className="mt-4 pt-3 border-t cos-border flex items-center justify-between gap-2 text-xs">
          <span className="cos-text-muted inline-flex items-center gap-1.5 truncate font-mono-code text-[11px]">
            <QrCode className="h-3.5 w-3.5 cos-primary-text shrink-0" />
            {student.roll_number}
          </span>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg cos-primary-bg text-[11px] font-semibold cursor-pointer shrink-0"
          >
            <Maximize2 className="h-3 w-3" /> Open QR Card
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {renderCard(true)}

      {expanded && (
        <div
          className="fixed inset-0 z-50 cos-modal-backdrop backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Digital QR ID Card"
        >
          <div className="relative max-w-sm w-full">
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="absolute -top-3 -right-3 z-10 p-2 rounded-full cos-surface border cos-border shadow-md cursor-pointer"
              aria-label="Close Digital QR ID Card"
            >
              <X className="h-4 w-4" />
            </button>
            {renderCard(false)}
          </div>
        </div>
      )}
    </>
  );
};
