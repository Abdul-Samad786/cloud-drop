import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { downloadPublicShare, getPublicShare } from "../api/shares";
import Logo from "../components/Logo.jsx";
import { Alert, Button, Card, Field, Spinner } from "../components/ui.jsx";
import { formatBytes, formatDate } from "../lib/format";
import { goTo } from "../lib/navigation";
import { MESSAGES, messageFor } from "../lib/shareMessages";

export default function PublicSharePage() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [password, setPassword] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getPublicShare(token)
      .then((data) => !cancelled && setInfo(data))
      .catch((err) => !cancelled && setLoadError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onDownload(e) {
    e.preventDefault();
    setBusy(true);
    setDownloadError("");
    try {
      const url = await downloadPublicShare(token, password);
      goTo(url);
    } catch (err) {
      setDownloadError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6"><Logo /></div>
      <Card className="w-full max-w-md">
        {!info && !loadError && <Spinner label="Opening link…" />}
        {loadError && (
          <div className="space-y-2">
            <h1 className="text-lg font-semibold">Link unavailable</h1>
            <Alert tone={loadError === MESSAGES.throttled ? "warning" : "error"}>{loadError}</Alert>
          </div>
        )}
        {info && (
          <form onSubmit={onDownload} className="space-y-4" noValidate>
            <div>
              <p className="text-sm text-slate-500">Someone shared a file with you</p>
              <h1 className="break-words text-lg font-semibold">{info.name}</h1>
              <p className="text-sm text-slate-600">
                {formatBytes(info.size)}
                {info.expires_at && ` · link expires ${formatDate(info.expires_at)}`}
              </p>
            </div>
            {info.password_required && (
              <Field id="share-password" label="Password" type="password" autoComplete="off"
                value={password} onChange={(e) => setPassword(e.target.value)} />
            )}
            <Alert tone={downloadError === MESSAGES.throttled ? "warning" : "error"}>{downloadError}</Alert>
            <Button type="submit" className="w-full"
              disabled={busy || (info.password_required && !password)}>
              {busy ? "Preparing download…" : "Download"}
            </Button>
          </form>
        )}
      </Card>
    </div>
  );
}
