import { Ban, CalendarClock, Check, Copy, Hash, Link2, Lock, Share2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, fieldErrors } from "../api/client";
import { createShare, listShares, revokeShare, shareStatus } from "../api/shares";
import { formatDate } from "../lib/format";
import Modal from "./Modal.jsx";
import PasswordToggle from "./PasswordToggle.jsx";
import { Alert, Badge, Button, Field, Skeleton } from "./ui.jsx";

const STATUS = {
  active: { label: "Active", tone: "green" },
  expired: { label: "Expired", tone: "grey" },
  revoked: { label: "Revoked", tone: "red" },
  used_up: { label: "Limit reached", tone: "amber" },
};

// Expiry chips just fill the same datetime-local value the custom picker uses.
const PRESETS = [
  { id: "never", label: "Never", hours: null },
  { id: "1h", label: "1 hour", hours: 1 },
  { id: "1d", label: "1 day", hours: 24 },
  { id: "7d", label: "7 days", hours: 24 * 7 },
  { id: "30d", label: "30 days", hours: 24 * 30 },
  { id: "custom", label: "Custom" },
];

function fullLink(share) {
  return `${window.location.origin}${share.path}`;
}

/** datetime-local value (local time, no zone) `hours` from now; 0 = now (the minimum). */
function localIn(hours = 0) {
  const d = new Date(Date.now() + hours * 3600_000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function SectionTitle({ children }) {
  return <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{children}</h3>;
}

export default function ShareDialog({ file, onClose }) {
  const [shares, setShares] = useState(null);
  const [form, setForm] = useState({ expiresAt: "", password: "", maxDownloads: "" });
  const [preset, setPreset] = useState("never");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const load = useCallback(async () => {
    try {
      setShares(await listShares(file.id));
    } catch (err) {
      setError(errorMessage(err, "Could not load the links."));
    }
  }, [file.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetching on open
    load();
  }, [load]);

  function choosePreset(p) {
    setPreset(p.id);
    if (p.id === "custom") return; // keep whatever is in the picker
    setForm((f) => ({ ...f, expiresAt: p.hours ? localIn(p.hours) : "" }));
  }

  async function onCreate(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setErrors({});
    try {
      const created = await createShare(file.id, {
        // datetime-local is the browser's local time; send an absolute instant.
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : "",
        password: form.password,
        maxDownloads: form.maxDownloads,
      });
      setForm({ expiresAt: "", password: "", maxDownloads: "" });
      setPreset("never");
      await load();
      await copy(created);
    } catch (err) {
      if (err.response?.status === 400) setErrors(fieldErrors(err));
      else setError(errorMessage(err, "Could not create the link."));
    } finally {
      setBusy(false);
    }
  }

  async function copy(share) {
    try {
      await navigator.clipboard.writeText(fullLink(share));
      setCopiedId(share.id);
      setTimeout(() => setCopiedId((id) => (id === share.id ? null : id)), 2000);
    } catch {
      setError("Copying is blocked in this browser. Select the link text and copy it by hand.");
    }
  }

  async function onRevoke(share) {
    setError("");
    try {
      await revokeShare(share.id);
      await load();
    } catch (err) {
      setError(errorMessage(err, "Could not revoke the link."));
    }
  }

  return (
    <Modal
      title={`Share "${file.original_name}"`}
      subtitle="Anyone with the link can download this file."
      icon={Share2}
      onClose={onClose}
    >
      <form onSubmit={onCreate} className="space-y-5" noValidate>
        <SectionTitle>New link</SectionTitle>

        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
            <CalendarClock className="h-4 w-4 text-ink-soft" aria-hidden="true" /> Expires
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Expiry presets">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset === p.id}
                onClick={() => choosePreset(p)}
                className={`h-8 rounded-full px-3 text-xs font-semibold ring-1 ring-inset transition duration-150 ${
                  preset === p.id
                    ? "bg-brand-600 text-white ring-brand-600 dark:bg-brand-500 dark:ring-brand-500"
                    : "bg-surface text-ink-muted ring-line hover:bg-surface-muted hover:text-ink"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === "custom" ? (
            <Field id="share-expires" label="Expiry date and time" type="datetime-local" min={localIn(0)}
              value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              error={errors.expires_at} />
          ) : (
            <>
              <p className="text-xs text-ink-soft">
                {form.expiresAt ? `Link stops working ${formatDate(new Date(form.expiresAt).toISOString())}.` : "The link never expires."}
              </p>
              {errors.expires_at && <p className="text-xs font-medium text-red-600 dark:text-red-400">{errors.expires_at}</p>}
            </>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="share-password" label="Password" icon={Lock} type={showPassword ? "text" : "password"}
            autoComplete="new-password" placeholder="Optional"
            value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
            error={errors.password}
            trailing={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />} />
          <Field id="share-max" label="Maximum downloads" icon={Hash} type="number" min={1} inputMode="numeric"
            placeholder="Unlimited"
            value={form.maxDownloads} onChange={(e) => setForm({ ...form, maxDownloads: e.target.value })}
            error={errors.max_downloads} />
        </div>

        <Button type="submit" icon={Link2} loading={busy} className="w-full sm:w-auto">
          {busy ? "Creating…" : "Create link"}
        </Button>
      </form>

      <div className="mt-7 space-y-3 border-t border-line pt-6">
        <div className="flex items-center justify-between">
          <SectionTitle>Links for this file</SectionTitle>
          {shares?.length > 0 && <span className="text-xs tabular-nums text-ink-soft">{shares.length}</span>}
        </div>
        <Alert>{error}</Alert>
        {shares === null && !error && (
          <div className="space-y-3" role="status" aria-label="Loading links">
            <Skeleton className="h-24 w-full rounded-ui" />
            <Skeleton className="h-24 w-full rounded-ui" />
          </div>
        )}
        {shares?.length === 0 && (
          <p className="rounded-ui border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">
            No links yet. Create one above.
          </p>
        )}
        <ul className="space-y-3">
          {shares?.map((share) => {
            const status = STATUS[shareStatus(share)];
            return (
              <li key={share.id} className="rounded-ui border border-line bg-surface-muted/40 p-3.5">
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone={status.tone} dot>{status.label}</Badge>
                  {share.has_password && <Badge tone="brand" icon={Lock}>Password</Badge>}
                  <span className="tabular-nums text-ink-muted">
                    {share.max_downloads != null
                      ? `${share.download_count} of ${share.max_downloads} downloads`
                      : `${share.download_count} ${share.download_count === 1 ? "download" : "downloads"} · no limit`}
                  </span>
                  {share.expires_at && (
                    <span className="tabular-nums text-ink-soft">· expires {formatDate(share.expires_at)}</span>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input readOnly value={fullLink(share)} aria-label="Share link"
                    onFocus={(e) => e.target.select()}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 font-mono text-xs text-ink-muted outline-none focus:border-brand-500" />
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" className="h-9 flex-1 sm:flex-none"
                      icon={copiedId === share.id ? Check : Copy} onClick={() => copy(share)}>
                      {copiedId === share.id ? "Copied!" : "Copy link"}
                    </Button>
                    {share.is_active && (
                      <Button variant="danger" size="sm" className="h-9 flex-1 sm:flex-none" icon={Ban} onClick={() => onRevoke(share)}>
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
