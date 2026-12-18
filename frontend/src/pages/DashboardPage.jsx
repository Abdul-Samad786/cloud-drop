import { useCallback, useEffect, useState } from "react";
import { fetchMe } from "../api/auth";
import { errorMessage } from "../api/client";
import { deleteFile, getDownloadUrl, listFiles } from "../api/files";
import FileList from "../components/FileList.jsx";
import ShareDialog from "../components/ShareDialog.jsx";
import StorageBar from "../components/StorageBar.jsx";
import UploadPanel from "../components/UploadPanel.jsx";
import { Alert, Card, Spinner } from "../components/ui.jsx";
import { USER_QUOTA_BYTES } from "../lib/format";
import { goTo } from "../lib/navigation";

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
  if (!me || !files) return <Spinner label="Loading your files…" />;

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <h1 className="text-xl font-semibold">Hello, {me.username}</h1>
        <StorageBar used={me.storage_used} quota={USER_QUOTA_BYTES} />
        <UploadPanel onUploaded={load} />
      </Card>
      <Card>
        <h2 className="mb-2 text-lg font-semibold">Your files</h2>
        <Alert>{actionError}</Alert>
        <FileList files={files} busyId={busyId} onDownload={onDownload} onDelete={onDelete} onShare={setSharing} />
      </Card>
      {sharing && <ShareDialog file={sharing} onClose={() => setSharing(null)} />}
    </div>
  );
}
