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

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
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

  const uploading = progress !== null;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Button onClick={() => inputRef.current?.click()} disabled={uploading}>
          {uploading ? "Uploading…" : "Upload file"}
        </Button>
        <input ref={inputRef} type="file" className="hidden" onChange={onPick} aria-label="Choose a file to upload" />
        <span className="text-xs text-slate-500">Up to {Math.round(MAX_FILE_SIZE / 1024 / 1024)} MB per file</span>
      </div>
      {uploading && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-600">
            <span className="truncate">{fileName}</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar"
            aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}
      <Alert>{error}</Alert>
      <Alert tone="success">{success}</Alert>
    </div>
  );
}
