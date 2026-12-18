export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function intFromEnv(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// Not returned by the API (see README "Known limitations"): build-time settings.
export const USER_QUOTA_BYTES = intFromEnv(import.meta.env.VITE_USER_QUOTA_BYTES, 500 * 1024 * 1024);
export const MAX_FILE_SIZE = intFromEnv(import.meta.env.VITE_MAX_FILE_SIZE, 50 * 1024 * 1024);
