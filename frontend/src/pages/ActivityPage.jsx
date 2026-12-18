import { ArrowDownToLine, Ban, CloudUpload, Download, Link2, ShieldAlert, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EVENT_LABELS, fetchActivity } from "../api/activity";
import { errorMessage } from "../api/client";
import { Alert, Button, Card, Skeleton } from "../components/ui.jsx";
import { formatDate, relativeTime } from "../lib/format";

const VISITOR_EVENTS = new Set(["share_download", "share_password_failed"]);

const EVENT_LOOK = {
  upload: { icon: CloudUpload, tone: "bg-brand-50 text-brand-600 ring-brand-100 dark:bg-brand-950/60 dark:text-brand-300 dark:ring-brand-900/60" },
  download: { icon: Download, tone: "bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900/60" },
  delete: { icon: Trash2, tone: "bg-red-50 text-red-600 ring-red-100 dark:bg-red-950/50 dark:text-red-300 dark:ring-red-900/60" },
  share_created: { icon: Link2, tone: "bg-violet-50 text-violet-600 ring-violet-100 dark:bg-violet-950/50 dark:text-violet-300 dark:ring-violet-900/60" },
  share_revoked: { icon: Ban, tone: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700" },
  share_download: { icon: ArrowDownToLine, tone: "bg-cyan-50 text-cyan-700 ring-cyan-100 dark:bg-cyan-950/50 dark:text-cyan-300 dark:ring-cyan-900/60" },
  share_password_failed: { icon: ShieldAlert, tone: "bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900/60" },
};

function TimelineSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading activity">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-4">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2 pt-1"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-24" /></div>
        </div>
      ))}
    </div>
  );
}

export default function ActivityPage() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(0); // last page loaded
  const [hasMore, setHasMore] = useState(false);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadPage = useCallback(async (next) => {
    setLoading(true);
    setError("");
    try {
      // Ask for a page number rather than following data.next: behind the Vite proxy
      // the backend builds `next` with its own host, which the browser cannot call.
      const data = await fetchActivity(next);
      setItems((prev) => (next === 1 ? data.results : [...prev, ...data.results]));
      setPage(next);
      setHasMore(Boolean(data.next));
      setCount(data.count);
    } catch (err) {
      setError(errorMessage(err, "Could not load activity."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetching on mount
    loadPage(1);
  }, [loadPage]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Activity</h1>
          <p className="mt-1 text-sm text-ink-soft">Everything that happened to your files, newest first.</p>
        </div>
        {count > 0 && (
          <span className="rounded-full bg-surface px-3 py-1 text-xs font-semibold tabular-nums text-ink-muted ring-1 ring-line">
            {count} events
          </span>
        )}
      </div>

      <Card>
        <Alert>{error}</Alert>
        {loading && items.length === 0 && <TimelineSkeleton />}
        {!loading && !error && items.length === 0 && (
          <p className="py-10 text-center text-sm text-ink-soft">No activity yet. Upload a file to get started.</p>
        )}

        <ol className="relative">
          {items.map((item, index) => {
            const look = EVENT_LOOK[item.event_type] || EVENT_LOOK.upload;
            const Icon = look.icon;
            const last = index === items.length - 1;
            return (
              <li key={item.id} className="relative flex gap-4 pb-6 last:pb-0">
                {!last && <span className="absolute left-5 top-11 -bottom-1 w-px bg-line" aria-hidden="true" />}
                <span className={`relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4 ${look.tone}`}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                    <p className="text-sm text-ink">
                      <span className="font-semibold">{EVENT_LABELS[item.event_type] || item.event_type}</span>
                      <span className="text-ink-soft"> · </span>
                      <span className="break-all text-ink-muted">{item.file_name}</span>
                    </p>
                    <time dateTime={item.created_at} title={formatDate(item.created_at)}
                      className="shrink-0 text-xs tabular-nums text-ink-soft">
                      {relativeTime(item.created_at)}
                    </time>
                  </div>
                  {VISITOR_EVENTS.has(item.event_type) && (
                    <p className="mt-0.5 text-xs text-ink-soft">by a visitor using your link</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {(hasMore || (loading && items.length > 0)) && (
          <div className="mt-6 flex justify-center border-t border-line pt-6">
            <Button variant="secondary" loading={loading} onClick={() => loadPage(page + 1)}>
              {loading ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
