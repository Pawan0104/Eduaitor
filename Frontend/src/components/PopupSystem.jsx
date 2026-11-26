import { useEffect, useId, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";

const MODAL_SIZE_CLASS = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
  "2xl": "max-w-6xl",
};

export const resolvePopupCloseAction = ({
  isDirty,
  submitting,
  forceDiscard = false,
  trigger,
  closeOnEscape = true,
  closeOnBackdrop = true,
}) => {
  if (submitting) return "ignore";
  if (trigger === "escape" && closeOnEscape === false) return "ignore";
  if (trigger === "backdrop" && closeOnBackdrop === false) return "ignore";
  if (isDirty && !forceDiscard) return "prompt_discard";
  return "close";
};

export const canStartSubmission = ({ submitting, disabled }) =>
  !submitting && !disabled;

export const serializeFormSnapshot = (value) =>
  JSON.stringify(value, (_key, current) => {
    if (current && typeof current === "object" && !Array.isArray(current)) {
      return Object.keys(current)
        .sort()
        .reduce((acc, key) => ({ ...acc, [key]: current[key] }), {});
    }
    return current;
  });

export const isSnapshotDirty = (snapshot, current) =>
  Boolean(snapshot) && snapshot !== serializeFormSnapshot(current);

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  size = "md",
  isDirty = false,
  submitting = false,
  closeOnEscape = true,
  closeOnBackdrop = true,
  headerVariant = "indigo",
  footer,
  children,
  testId = "erp-modal-backdrop",
}) {
  const titleId = useId();
  const [showDiscardPrompt, setShowDiscardPrompt] = useState(false);

  useEffect(() => {
    if (!open) setShowDiscardPrompt(false);
  }, [open]);

  const attemptClose = (trigger, forceDiscard = false) => {
    const result = resolvePopupCloseAction({
      isDirty,
      submitting,
      forceDiscard,
      trigger,
      closeOnEscape,
      closeOnBackdrop,
    });
    if (result === "close") {
      setShowDiscardPrompt(false);
      onClose();
    } else if (result === "prompt_discard") {
      setShowDiscardPrompt(true);
    }
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        attemptClose("escape");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!open) return null;

  const headerClass =
    headerVariant === "danger"
      ? "bg-rose-700 text-white"
      : headerVariant === "slate"
        ? "bg-slate-900 text-white"
        : "bg-[#4834b8] text-white";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4 overflow-y-auto print:hidden"
      onClick={() => attemptClose("backdrop")}
      data-testid={testId}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className={`bg-white border border-slate-200 rounded-2xl shadow-2xl w-full ${MODAL_SIZE_CLASS[size]} max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className={`px-5 py-4 flex items-start justify-between gap-3 shrink-0 ${headerClass}`}>
          <div className="min-w-0">
            <h3 id={titleId} className="text-sm sm:text-base font-bold leading-snug">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11.5px] text-white/80 mt-0.5 leading-snug">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => attemptClose("close_button")}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showDiscardPrompt && (
          <div className="px-5 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="font-semibold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              You have unsaved changes. Discard and close?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDiscardPrompt(false)}
                className="px-2.5 py-1 rounded border border-amber-300 bg-white text-amber-900 font-semibold cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => attemptClose("close_button", true)}
                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
              >
                Discard &amp; Close
              </button>
            </div>
          </div>
        )}

        <div className="p-5 overflow-y-auto flex-1 text-xs text-slate-800">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2 shrink-0 text-xs">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onCancel,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "danger",
  submitting = false,
  testId = "erp-confirm-dialog",
}) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting, onCancel]);

  if (!open) return null;

  const confirmClass =
    variant === "danger"
      ? "bg-rose-600 hover:bg-rose-700 text-white"
      : variant === "warning"
        ? "bg-amber-600 hover:bg-amber-700 text-white"
        : "bg-[#4834b8] hover:bg-[#3a289c] text-white";

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4 print:hidden"
      onClick={() => {
        if (!submitting) onCancel();
      }}
      data-testid={testId}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div className="p-5 space-y-3 text-xs">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                variant === "danger"
                  ? "bg-rose-50 text-rose-600"
                  : variant === "warning"
                    ? "bg-amber-50 text-amber-600"
                    : "bg-indigo-50 text-[#4834b8]"
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 id={titleId} className="text-sm font-bold text-slate-900">
                {title}
              </h3>
              <p className="text-slate-600 leading-relaxed mt-1">{description}</p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={!canStartSubmission({ submitting })}
              onClick={() => {
                if (canStartSubmission({ submitting })) onConfirm();
              }}
              className={`px-4 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${confirmClass}`}
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{confirmLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
