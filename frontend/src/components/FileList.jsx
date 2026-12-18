import { formatBytes, formatDate } from "../lib/format";
import { Button } from "./ui.jsx";

export default function FileList({ files, busyId, onDownload, onDelete, onShare }) {
  if (files.length === 0) {
    return <p className="py-8 text-center text-sm text-slate-500">No files yet. Upload your first one above.</p>;
  }
  return (
    <ul className="divide-y divide-slate-200">
      {files.map((file) => (
        <li key={file.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="truncate font-medium" title={file.original_name}>{file.original_name}</p>
            <p className="text-xs text-slate-500">
              {formatBytes(file.size)} · {formatDate(file.created_at)}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="secondary" onClick={() => onDownload(file)} disabled={busyId === file.id}>
              Download
            </Button>
            <Button variant="secondary" onClick={() => onShare(file)}>Share</Button>
            <Button variant="danger" onClick={() => onDelete(file)} disabled={busyId === file.id}>
              Delete
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
