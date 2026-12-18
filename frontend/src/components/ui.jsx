/** Shared building blocks. All colours, radii and shadows come from the tokens in index.css. */
import { AlertCircle, CheckCircle2, Info, Loader2, TriangleAlert } from "lucide-react";

export function Spinner({ label = "Loading…", className = "" }) {
  return (
    <div role="status" className={`flex items-center gap-2 text-sm text-ink-soft ${className}`}>
      <Loader2 className="h-4 w-4 animate-spin text-brand-500" aria-hidden="true" />
      {label}
    </div>
  );
}

const ALERT = {
  error: {
    icon: AlertCircle,
    box: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
    iconColor: "text-red-500 dark:text-red-400",
  },
  success: {
    icon: CheckCircle2,
    box: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200",
    iconColor: "text-emerald-500 dark:text-emerald-400",
  },
  info: {
    icon: Info,
    box: "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-900/60 dark:bg-brand-950/40 dark:text-brand-200",
    iconColor: "text-brand-500 dark:text-brand-300",
  },
  warning: {
    icon: TriangleAlert,
    box: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200",
    iconColor: "text-amber-500 dark:text-amber-400",
  },
};

export function Alert({ tone = "error", children, className = "" }) {
  if (!children) return null;
  const { icon: Icon, box, iconColor } = ALERT[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex animate-fade-in items-start gap-3 rounded-ui border px-4 py-3 text-sm leading-relaxed ${box} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const BUTTON = {
  primary:
    "bg-brand-gradient text-white shadow-glow hover:brightness-110 active:brightness-95 disabled:opacity-60 disabled:shadow-none",
  secondary:
    "border border-line bg-surface text-ink shadow-soft hover:border-line-strong hover:bg-surface-muted disabled:text-ink-soft",
  ghost: "text-ink-muted hover:bg-surface-muted hover:text-ink disabled:text-ink-soft",
  danger:
    "border border-red-200 bg-surface text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40 disabled:opacity-60",
};

const SIZE = {
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-11 px-5 text-[15px] gap-2",
  sm: "h-8 px-3 text-xs gap-1.5",
};

/**
 * `loading` swaps the icon for a spinner and disables the button; the label stays the
 * caller's text so screen readers and tests read the same words.
 */
export function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  className = "",
  disabled,
  children,
  ...props
}) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex select-none items-center justify-center rounded-ui font-semibold transition duration-150 ease-out disabled:cursor-not-allowed ${SIZE[size]} ${BUTTON[variant]} ${className}`}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        Icon && <Icon className="h-4 w-4" aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

/** Square icon-only button with an accessible name and a hover/focus tooltip. */
export function IconButton({ icon: Icon, label, tone = "default", className = "", ...props }) {
  const tones = {
    default: "text-ink-muted hover:bg-surface-muted hover:text-ink",
    brand: "text-ink-muted hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-950/50 dark:hover:text-brand-300",
    danger: "text-ink-muted hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300",
  };
  return (
    <span className="group/tip relative inline-flex">
      <button
        type="button"
        aria-label={label}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-ui transition duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]} ${className}`}
        {...props}
      >
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs font-medium text-canvas opacity-0 shadow-lift transition duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}

export function Field({ label, error, hint, id, icon: Icon, trailing, className = "", ...inputProps }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        {Icon && (
          <Icon
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft"
            aria-hidden="true"
          />
        )}
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={`block h-11 w-full rounded-ui border bg-surface text-sm text-ink placeholder:text-ink-soft shadow-sm outline-none transition duration-150 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 ${
            Icon ? "pl-10" : "pl-3.5"
          } ${trailing ? "pr-11" : "pr-3.5"} ${
            error ? "border-red-400 focus:border-red-500 focus:ring-red-500/15" : "border-line hover:border-line-strong"
          }`}
          {...inputProps}
        />
        {trailing && <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</div>}
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-ink-soft">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

export function Card({ children, className = "", as: Tag = "section", padded = true }) {
  return (
    <Tag className={`rounded-card border border-line bg-surface shadow-soft ${padded ? "p-6 sm:p-7" : ""} ${className}`}>
      {children}
    </Tag>
  );
}

const BADGE = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-400/20",
  grey: "bg-surface-muted text-ink-muted ring-line-strong/60",
  red: "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-400/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-400/20",
  brand: "bg-brand-50 text-brand-700 ring-brand-600/20 dark:bg-brand-950/50 dark:text-brand-300 dark:ring-brand-400/20",
};

export function Badge({ tone = "grey", icon: Icon, children, dot = false }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {Icon && <Icon className="h-3 w-3" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Skeleton({ className = "" }) {
  return <div className={`animate-shimmer rounded-md bg-surface-muted ${className}`} aria-hidden="true" />;
}

/** Big round icon on a tinted background, used for empty and error states. */
export function IconBadge({ icon: Icon, tone = "brand", size = "lg" }) {
  const tones = {
    brand: "bg-brand-50 text-brand-600 ring-brand-100 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-900/60",
    red: "bg-red-50 text-red-600 ring-red-100 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900/60",
    amber: "bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900/60",
    grey: "bg-surface-muted text-ink-muted ring-line",
  };
  const sizes = { lg: "h-14 w-14 [&>svg]:h-7 [&>svg]:w-7", md: "h-11 w-11 [&>svg]:h-5 [&>svg]:w-5" };
  return (
    <div className={`inline-flex items-center justify-center rounded-2xl ring-8 ${tones[tone]} ${sizes[size]}`}>
      <Icon aria-hidden="true" />
    </div>
  );
}
