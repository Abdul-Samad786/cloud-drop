import { formatBytes } from "../lib/format";

export default function StorageBar({ used, quota }) {
  const pct = quota > 0 ? Math.min(100, (used / quota) * 100) : 0;
  const color = pct >= 90 ? "bg-red-500" : pct >= 75 ? "bg-amber-500" : "bg-blue-600";
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm text-slate-600">
        <span>Storage</span>
        <span>
          {formatBytes(used)} of {formatBytes(quota)} used
        </span>
      </div>
      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
      >
        <div className={`h-full ${color} transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
