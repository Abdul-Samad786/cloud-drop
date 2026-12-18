import { HardDrive } from "lucide-react";
import { formatBytes } from "../lib/format";

export default function StorageBar({ used, quota }) {
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
  const free = Math.max(0, quota - used);
  const bar = pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-500" : "bg-brand-gradient";
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-ui bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-300">
            <HardDrive className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-medium text-ink-muted">Storage</p>
            <p className="text-lg font-semibold tabular-nums tracking-tight text-ink">
              {formatBytes(used)} <span className="text-sm font-normal text-ink-soft">of {formatBytes(quota)} used</span>
            </p>
          </div>
        </div>
        <p className="text-sm font-semibold tabular-nums text-ink-muted">{Math.round(pct)}%</p>
      </div>
      <div
        className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-surface-muted ring-1 ring-inset ring-line"
        role="progressbar"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className={`h-full rounded-full ${bar} transition-[width] duration-500 ease-out`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 text-xs tabular-nums text-ink-soft">{formatBytes(free)} free</p>
    </div>
  );
}
