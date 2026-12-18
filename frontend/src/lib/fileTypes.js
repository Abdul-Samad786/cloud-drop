import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from "lucide-react";

// Coloured icon per kind of file. Purely visual: derived from the name and content type.
const KINDS = {
  image: { icon: FileImage, tone: "bg-pink-50 text-pink-600 dark:bg-pink-950/50 dark:text-pink-300" },
  video: { icon: FileVideo, tone: "bg-violet-50 text-violet-600 dark:bg-violet-950/50 dark:text-violet-300" },
  audio: { icon: FileAudio, tone: "bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-300" },
  pdf: { icon: FileText, tone: "bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-300" },
  doc: { icon: FileText, tone: "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300" },
  sheet: { icon: FileSpreadsheet, tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300" },
  slides: { icon: Presentation, tone: "bg-orange-50 text-orange-600 dark:bg-orange-950/50 dark:text-orange-300" },
  archive: { icon: FileArchive, tone: "bg-yellow-50 text-yellow-700 dark:bg-yellow-950/50 dark:text-yellow-300" },
  code: { icon: FileCode, tone: "bg-cyan-50 text-cyan-700 dark:bg-cyan-950/50 dark:text-cyan-300" },
  other: { icon: File, tone: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
};

const BY_EXT = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", svg: "image", heic: "image", bmp: "image",
  mp4: "video", mov: "video", mkv: "video", webm: "video", avi: "video",
  mp3: "audio", wav: "audio", flac: "audio", m4a: "audio", ogg: "audio",
  pdf: "pdf",
  doc: "doc", docx: "doc", txt: "doc", md: "doc", rtf: "doc", odt: "doc",
  xls: "sheet", xlsx: "sheet", csv: "sheet", ods: "sheet",
  ppt: "slides", pptx: "slides", key: "slides", odp: "slides",
  zip: "archive", rar: "archive", "7z": "archive", tar: "archive", gz: "archive",
  js: "code", jsx: "code", ts: "code", py: "code", json: "code", html: "code", css: "code", sh: "code", yml: "code", yaml: "code",
};

export function fileKind(name = "", contentType = "") {
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  if (BY_EXT[ext]) return KINDS[BY_EXT[ext]];
  const major = contentType.split("/")[0];
  if (KINDS[major]) return KINDS[major];
  return KINDS.other;
}
