import { CloudUpload } from "lucide-react";
import { useRef, useState } from "react";
import { uploadFile } from "../api/files";
import { MAX_FILE_SIZE } from "../lib/format";
import { Alert, Button } from "./ui.jsx";

export default function UploadPanel({ onUploaded }) {
  const inputRef = useRef(null);
  const [progress, setProgress] = useState(null); // null = idle, 0-100 while uploading
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dragging, setDragging] = useState(false);

  // The one upload handler, used by both the file picker and drag-and-drop.
  async function startUpload(file) {
    if (!file) return;
    setError("");
    setSuccess("");
    setFileName(file.name);
    setProgress(0);
    try {
      await uploadFile(file, { onProgress: setProgress, maxFileSize: MAX_FILE_SIZE });
      setSuccess(`"${file.name}" uploaded.`);
      onUploaded?.();
    } catch (err) {
      setError(err.message || "Upload failed.");
    } finally {
      setProgress(null);
    }
  }

  function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    startUpload(file);
  }

  const uploading = progress !== null;

  function onDragOver(e) {
    e.preventDefault();
    if (!uploading) setDragging(true);
  }
  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (!uploading) startUpload(e.dataTransfer.files?.[0]);
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`relative flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition duration-200 sm:py-12 ${
          dragging
            ? "scale-[1.01] border-brand-500 bg-brand-50/70 dark:bg-brand-950/40"
            : "border-line-strong bg-surface-muted/50 hover:border-brand-300 dark:hover:border-brand-700"
        }`}
      >
        <span
          className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl transition duration-200 ${
            dragging ? "bg-brand-gradient text-white shadow-glow" : "bg-surface text-brand-600 shadow-soft ring-1 ring-line dark:text-brand-300"
          }`}
        >
          <CloudUpload className="h-7 w-7" aria-hidden="true" />
        </span>
        <p className="mt-4 text-base font-semibold text-ink">
          {dragging ? "Drop to upload" : "Drag a file here, or choose one"}
        </p>
        <p className="mt-1 text-sm text-ink-soft">
          Up to {Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB per file · goes straight to secure storage
        </p>
        <Button className="mt-5" onClick={() => inputRef.current?.click()} disabled={uploading} loading={uploading}>
          {uploading ? "Uploading…" : "Upload file"}
        </Button>
        <input ref={inputRef} type="file" className="hidden" onChange={onPick} aria-label="Choose a file to upload" />
      </div>

      {uploading && (
        <div className="animate-fade-in rounded-ui border border-line bg-surface px-4 py-3 shadow-soft">
          <div className="mb-2 flex justify-between gap-3 text-sm">
            <span className="truncate font-medium text-ink">{fileName}</span>
            <span className="shrink-0 font-semibold tabular-nums text-brand-600 dark:text-brand-300">{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted" role="progressbar"
            aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <div className="h-full rounded-full bg-brand-gradient transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
      <Alert>{error}</Alert>
      <Alert tone="success">{success}</Alert>
    </div>
  );
}
