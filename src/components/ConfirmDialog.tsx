import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  requiredText?: string;
  requiredTextLabel?: string;
  hideConfirmUntilMatch?: boolean;
  onConfirm: (typedValue?: string) => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = true,
  busy = false,
  requiredText,
  requiredTextLabel,
  hideConfirmUntilMatch = false,
  onConfirm,
  onCancel,
}) => {
  const inputId = useId();
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (open) setTypedText('');
  }, [open, requiredText]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const isMatch = !requiredText || typedText === requiredText;
  const showConfirmButton = !requiredText || !hideConfirmUntilMatch || isMatch;

  return (
    <div
      className="fixed inset-0 z-50 cos-modal-backdrop backdrop-blur-sm flex items-center justify-center p-4"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="cos-card max-w-md w-full p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className={`h-5 w-5 shrink-0 ${danger ? 'cos-danger-text' : 'cos-warning-text'}`} />
            <h2 id="confirm-dialog-title" className="font-display text-base font-bold">
              {title}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1 rounded-lg hover:cos-surface-muted cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p id="confirm-dialog-desc" className="text-sm cos-text-muted leading-relaxed">
          {message}
        </p>

        {requiredText && (
          <div className="space-y-1.5">
            <label htmlFor={inputId} className="block text-xs font-semibold">
              {requiredTextLabel ?? `Type "${requiredText}" to confirm`}
            </label>
            <input
              id={inputId}
              type="text"
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={requiredText}
              className="w-full px-3.5 py-2 rounded-xl border cos-border cos-surface-muted cos-text text-sm font-mono-code outline-none"
            />
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border cos-border text-xs font-medium hover:cos-surface-muted cursor-pointer"
          >
            {cancelLabel}
          </button>
          {showConfirmButton && (
            <button
              type="button"
              disabled={busy || !isMatch}
              onClick={() => onConfirm(typedText)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                danger ? 'cos-alert-danger border' : 'cos-primary-bg'
              }`}
            >
              {busy ? 'Processing…' : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
