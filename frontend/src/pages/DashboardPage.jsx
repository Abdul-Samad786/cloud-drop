import { useCallback, useEffect, useState } from "react";
import { fetchMe } from "../api/auth";
import { errorMessage } from "../api/client";
import { deleteFile, getDownloadUrl, listFiles } from "../api/files";
import FileList from "../components/FileList.jsx";
import ShareDialog from "../components/ShareDialog.jsx";
import StorageBar from "../components/StorageBar.jsx";
import UploadPanel from "../components/UploadPanel.jsx";
import { Alert, Card, Skeleton } from "../components/ui.jsx";
import { USER_QUOTA_BYTES } from "../lib/format";
import { goTo } from "../lib/navigation";

function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading your files">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-4"><Skeleton className="h-10 w-40" /><Skeleton className="h-2.5 w-full" /><Skeleton className="h-3 w-24" /></Card>
        <Card className="lg:col-span-2"><Skeleton className="mx-auto h-40 w-full" /></Card>
      </div>
      <Card className="space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton className="h-10 w-10" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </Card>
    </div>
  );
}

export default function DashboardPage() {
  const [me, setMe] = useState(null);
  const [files, setFiles] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [sharing, setSharing] = useState(null);

  const load = useCallback(async () => {
    try {
      const [meData, fileData] = await Promise.all([fetchMe(), listFiles()]);
      setMe(meData);
      setFiles(fileData);
      setLoadError("");
    } catch (err) {
      if (err.response?.status !== 401) setLoadError(errorMessage(err, "Could not load your files."));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetching on mount
    load();
  }, [load]);

  async function onDownload(file) {
    setActionError("");
    setBusyId(file.id);
    try {
      const url = await getDownloadUrl(file.id);
      goTo(url); // the signed URL is only valid for 120 seconds
    } catch (err) {
      setActionError(errorMessage(err, "Could not start the download."));
    } finally {
      setBusyId(null);
    }
  }

  async function onDelete(file) {
    if (!window.confirm(`Delete "${file.original_name}"? This cannot be undone.`)) return;
    setActionError("");
    setBusyId(file.id);
    try {
      await deleteFile(file.id);
      await load();
    } catch (err) {
      setActionError(errorMessage(err, "Could not delete the file."));
    } finally {
      setBusyId(null);
    }
  }

  if (loadError) return <Alert>{loadError}</Alert>;
  if (!me || !files) return <DashboardSkeleton />;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">Hello, {me.username}</h1>
        <p className="mt-1 text-sm text-ink-soft">
          <span className="tabular-nums">{files.length}</span> {files.length === 1 ? "file" : "files"} in your locker
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col justify-center">
          <StorageBar used={me.storage_used} quota={USER_QUOTA_BYTES} />
        </Card>
        <div className="lg:col-span-2">
          <UploadPanel onUploaded={load} />
        </div>
      </div>

      <Card padded={false} className="overflow-hidden">
        <div className="flex items-center justify-between px-6 pb-4 pt-6">
          <h2 className="text-lg font-semibold tracking-tight text-ink">Your files</h2>
        </div>
        {actionError && <div className="px-6 pb-4"><Alert>{actionError}</Alert></div>}
        <FileList files={files} busyId={busyId} onDownload={onDownload} onDelete={onDelete} onShare={setSharing} />
      </Card>

      {sharing && <ShareDialog file={sharing} onClose={() => setSharing(null)} />}
    </div>
  );
}
