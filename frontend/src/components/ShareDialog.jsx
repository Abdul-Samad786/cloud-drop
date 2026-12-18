import { useCallback, useEffect, useState } from "react";
import { errorMessage, fieldErrors } from "../api/client";
import { createShare, listShares, revokeShare, shareStatus } from "../api/shares";
import { formatDate } from "../lib/format";
import Modal from "./Modal.jsx";
import { Alert, Button, Field, Spinner } from "./ui.jsx";

const STATUS = {
  active: { label: "Active", className: "bg-green-100 text-green-800" },
  revoked: { label: "Revoked", className: "bg-slate-200 text-slate-700" },
  expired: { label: "Expired", className: "bg-amber-100 text-amber-900" },
  used_up: { label: "Limit reached", className: "bg-amber-100 text-amber-900" },
};

function fullLink(share) {
  return `${window.location.origin}${share.path}`;
}

/** datetime-local value (local time, no zone) for "now", used as the minimum. */
function localNow() {
  const d = new Date();
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function ShareDialog({ file, onClose }) {
  const [shares, setShares] = useState(null);
  const [form, setForm] = useState({ expiresAt: "", password: "", maxDownloads: "" });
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
    <Modal title={`Share "${file.original_name}"`} onClose={onClose}>
      <form onSubmit={onCreate} className="space-y-3 border-b border-slate-200 pb-5" noValidate>
        <p className="text-sm text-slate-600">Anyone with the link can download this file. All options are optional.</p>
        <Field id="share-expires" label="Expires" type="datetime-local" min={localNow()}
          value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
          error={errors.expires_at} hint="Leave empty for a link that never expires." />
        <Field id="share-password" label="Password" type="password" autoComplete="new-password"
          value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
          error={errors.password} hint="Visitors must enter it before downloading." />
        <Field id="share-max" label="Maximum downloads" type="number" min={1} inputMode="numeric"
          value={form.maxDownloads} onChange={(e) => setForm({ ...form, maxDownloads: e.target.value })}
          error={errors.max_downloads} hint="Leave empty for unlimited." />
        <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create link"}</Button>
      </form>

      <div className="mt-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-700">Links for this file</h3>
        <Alert>{error}</Alert>
        {shares === null && !error && <Spinner />}
        {shares?.length === 0 && <p className="text-sm text-slate-500">No links yet.</p>}
        <ul className="space-y-3">
          {shares?.map((share) => {
            const status = STATUS[shareStatus(share)];
            return (
              <li key={share.id} className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2 py-0.5 font-medium ${status.className}`}>{status.label}</span>
                  {share.has_password && <span className="rounded-full bg-slate-100 px-2 py-0.5">Password</span>}
                  <span className="text-slate-600">
                    Downloads: {share.download_count}
                    {share.max_downloads != null ? ` of ${share.max_downloads}` : " (no limit)"}
                  </span>
                  {share.expires_at && <span className="text-slate-600">Expires {formatDate(share.expires_at)}</span>}
                </div>
                <input readOnly value={fullLink(share)} aria-label="Share link"
                  onFocus={(e) => e.target.select()}
                  className="mb-2 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs" />
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => copy(share)}>
                    {copiedId === share.id ? "Copied!" : "Copy link"}
                  </Button>
                  {share.is_active && (
                    <Button variant="danger" onClick={() => onRevoke(share)}>Revoke</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
