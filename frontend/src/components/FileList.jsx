import { Download, Share2, Trash2 } from "lucide-react";
import { formatBytes, formatDate } from "../lib/format";
import FileIcon from "./FileIcon.jsx";
import { IconButton } from "./ui.jsx";

function EmptyIllustration() {
  // Inline SVG (no external images; CSP-safe). Colours follow the theme via currentColor.
  return (
    <svg viewBox="0 0 160 120" className="h-28 w-36 text-brand-500" aria-hidden="true">
      <ellipse cx="80" cy="108" rx="52" ry="6" className="fill-current opacity-10" />
      <path d="M30 40a10 10 0 0 1 10-10h22l8 9h50a10 10 0 0 1 10 10v45a10 10 0 0 1-10 10H40a10 10 0 0 1-10-10z"
        className="fill-current opacity-15" />
      <path d="M36 50a8 8 0 0 1 8-8h72a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8z"
        className="fill-current opacity-25" />
      <path d="M80 60v22M70 70l10-10 10 10" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="128" cy="24" r="4" className="fill-current opacity-40" />
      <circle cx="22" cy="62" r="3" className="fill-current opacity-30" />
      <circle cx="140" cy="70" r="2.5" className="fill-current opacity-30" />
    </svg>
  );
}

function Actions({ file, busy, onDownload, onShare, onDelete }) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      <IconButton icon={Download} label="Download" tone="brand" onClick={() => onDownload(file)} disabled={busy} />
      <IconButton icon={Share2} label="Share" tone="brand" onClick={() => onShare(file)} />
      <IconButton icon={Trash2} label="Delete" tone="danger" onClick={() => onDelete(file)} disabled={busy} />
    </div>
  );
}

export default function FileList({ files, busyId, onDownload, onDelete, onShare }) {
  if (files.length === 0) {
    return (
      <div className="flex flex-col items-center px-6 py-14 text-center">
        <EmptyIllustration />
        <p className="mt-4 text-base font-semibold text-ink">No files yet</p>
        <p className="mt-1 max-w-xs text-sm text-ink-soft">Upload your first file above. It will show up here, ready to download or share.</p>
      </div>
    );
  }

  const props = { onDownload, onShare, onDelete };
  return (
    <>
      {/* Desktop: table */}
      <table className="hidden w-full table-fixed text-left text-sm md:table">
        <thead>
          <tr className="border-y border-line bg-surface-muted/70 text-xs font-semibold uppercase tracking-wide text-ink-soft">
            <th scope="col" className="py-3 pl-6 pr-3 font-semibold">Name</th>
            <th scope="col" className="w-28 px-3 py-3 text-right font-semibold">Size</th>
            <th scope="col" className="w-52 px-3 py-3 font-semibold">Uploaded</th>
            <th scope="col" className="w-40 py-3 pl-3 pr-6 text-right font-semibold"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {files.map((file) => (
            <tr key={file.id} className="group transition-colors duration-150 hover:bg-surface-muted/60">
              <td className="py-3 pl-6 pr-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileIcon name={file.original_name} contentType={file.content_type} />
                  <span className="truncate font-medium text-ink" title={file.original_name}>{file.original_name}</span>
                </div>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-ink-muted">{formatBytes(file.size)}</td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums text-ink-muted">{formatDate(file.created_at)}</td>
              <td className="py-3 pl-3 pr-6">
                <Actions file={file} busy={busyId === file.id} {...props} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Mobile: cards */}
      <ul className="grid gap-3 p-4 md:hidden">
        {files.map((file) => (
          <li key={file.id} className="rounded-ui border border-line bg-surface p-3 shadow-soft">
            <div className="flex items-center gap-3">
              <FileIcon name={file.original_name} contentType={file.content_type} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink" title={file.original_name}>{file.original_name}</p>
                <p className="text-xs tabular-nums text-ink-soft">
                  {formatBytes(file.size)} · {formatDate(file.created_at)}
                </p>
              </div>
            </div>
            <div className="mt-2 border-t border-line pt-2">
              <Actions file={file} busy={busyId === file.id} {...props} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
