import { Ban, Clock, Download, Hourglass, KeyRound, Lock, ShieldCheck, TriangleAlert, Unlink, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { downloadPublicShare, getPublicShare } from "../api/shares";
import FileIcon from "../components/FileIcon.jsx";
import Logo from "../components/Logo.jsx";
import PasswordToggle from "../components/PasswordToggle.jsx";
import { Badge, Button, Field, IconBadge, Spinner } from "../components/ui.jsx";
import { formatBytes, formatDate } from "../lib/format";
import { goTo } from "../lib/navigation";
import { MESSAGES, messageFor } from "../lib/shareMessages";

// One look per outcome. The texts themselves come from shareMessages (unchanged).
const LOOK = {
  [MESSAGES.notFound]: { icon: Unlink, tone: "grey", title: "Link unavailable" },
  [MESSAGES.wrongPassword]: { icon: KeyRound, tone: "red", title: "Wrong password" },
  [MESSAGES.limitReached]: { icon: Ban, tone: "amber", title: "Download limit reached" },
  [MESSAGES.throttled]: { icon: Clock, tone: "brand", title: "Slow down a little" },
  [MESSAGES.offline]: { icon: WifiOff, tone: "grey", title: "You're offline" },
  [MESSAGES.generic]: { icon: TriangleAlert, tone: "red", title: "Something went wrong" },
};

const INLINE = {
  grey: "border-line bg-surface-muted text-ink-muted",
  red: "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200",
  amber: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200",
  brand: "border-brand-200 bg-brand-50 text-brand-800 dark:border-brand-900/60 dark:bg-brand-950/40 dark:text-brand-200",
};

function DownloadProblem({ message }) {
  if (!message) return null;
  const { icon: Icon, tone, title } = LOOK[message] || LOOK[MESSAGES.generic];
  return (
    <div role="alert" className={`flex animate-fade-in gap-3 rounded-ui border px-4 py-3 text-left text-sm ${INLINE[tone]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 opacity-90">{message}</p>
      </div>
    </div>
  );
}

export default function PublicSharePage() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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

  const look = loadError ? LOOK[loadError] || LOOK[MESSAGES.generic] : null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-brand-soft px-4 py-12">
      <div className="mb-8"><Logo /></div>
      <div className="w-full max-w-md animate-scale-in rounded-card border border-line bg-surface p-7 text-center shadow-lift sm:p-9">
        {!info && !loadError && <Spinner label="Opening link…" className="justify-center py-10" />}

        {loadError && (
          <div className="py-2">
            <IconBadge icon={look.icon} tone={look.tone} />
            <h1 className="mt-6 text-xl font-bold tracking-tight text-ink">{look.title}</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-muted">{loadError}</p>
          </div>
        )}

        {info && (
          <form onSubmit={onDownload} className="space-y-6" noValidate>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-600 dark:text-brand-300">
                Someone shared a file with you
              </p>
              <div className="mt-5 flex justify-center">
                <FileIcon name={info.name} size="xl" />
              </div>
              <h1 className="mt-5 break-words text-xl font-bold tracking-tight text-ink">{info.name}</h1>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <Badge tone="grey"><span className="tabular-nums">{formatBytes(info.size)}</span></Badge>
                {info.expires_at && (
                  <Badge tone="amber" icon={Hourglass}>Expires {formatDate(info.expires_at)}</Badge>
                )}
                {info.password_required && <Badge tone="brand" icon={Lock}>Password protected</Badge>}
              </div>
            </div>

            {info.password_required && (
              <div className="text-left">
                <Field id="share-password" label="Password" icon={KeyRound} type={showPassword ? "text" : "password"}
                  autoComplete="off" placeholder="Enter the password you were given"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  trailing={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />} />
              </div>
            )}

            <DownloadProblem message={downloadError} />

            <Button type="submit" size="lg" icon={Download} loading={busy} className="w-full"
              disabled={info.password_required && !password}>
              {busy ? "Preparing download…" : "Download"}
            </Button>
            <p className="flex items-center justify-center gap-1.5 text-xs text-ink-soft">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Delivered through a private, short-lived link
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
