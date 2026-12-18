import { useCallback, useEffect, useState } from "react";
import { EVENT_LABELS, fetchActivity } from "../api/activity";
import { errorMessage } from "../api/client";
import { Alert, Button, Card, Spinner } from "../components/ui.jsx";
import { formatDate } from "../lib/format";

const VISITOR_EVENTS = new Set(["share_download", "share_password_failed"]);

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
    <Card>
      <div className="mb-4 flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Activity</h1>
        {count > 0 && <span className="text-sm text-slate-500">{count} events</span>}
      </div>
      <Alert>{error}</Alert>
      {!loading && !error && items.length === 0 && (
        <p className="py-8 text-center text-sm text-slate-500">No activity yet.</p>
      )}
      <ul className="divide-y divide-slate-200">
        {items.map((item) => (
          <li key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm">
                <span className="font-medium">{EVENT_LABELS[item.event_type] || item.event_type}</span>
                {" · "}
                <span className="break-all text-slate-700">{item.file_name}</span>
              </p>
              {VISITOR_EVENTS.has(item.event_type) && (
                <p className="text-xs text-slate-500">by a visitor using your link</p>
              )}
            </div>
            <time dateTime={item.created_at} className="shrink-0 text-xs text-slate-500">
              {formatDate(item.created_at)}
            </time>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        {loading && <Spinner />}
        {!loading && hasMore && (
          <Button variant="secondary" onClick={() => loadPage(page + 1)}>Load more</Button>
        )}
      </div>
    </Card>
  );
}
