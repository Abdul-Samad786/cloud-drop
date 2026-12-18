import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/** Accessible modal: Escape and the backdrop close it; focus moves into the dialog. */
export default function Modal({ title, subtitle, icon: Icon, onClose, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    dialogRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center overflow-y-auto bg-slate-950/45 p-3 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        className="w-full max-w-lg animate-scale-in rounded-card border border-line bg-surface shadow-lift outline-none"
      >
        <div className="flex items-start gap-3 border-b border-line px-6 py-5">
          {Icon && (
            <div className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-ui bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-300">
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 id="modal-title" className="truncate text-base font-semibold text-ink">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-1 inline-flex h-9 w-9 items-center justify-center rounded-ui text-ink-soft transition hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
