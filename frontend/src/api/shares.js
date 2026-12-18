import { api, publicApi } from "./client";

export async function listShares(fileId) {
  const { data } = await api.get(`/files/${fileId}/shares/`);
  return data;
}

export async function createShare(fileId, { expiresAt, password, maxDownloads }) {
  const body = {};
  if (expiresAt) body.expires_at = expiresAt;
  if (password) body.password = password;
  if (maxDownloads) body.max_downloads = Number(maxDownloads);
  const { data } = await api.post(`/files/${fileId}/shares/`, body);
  return data;
}

export async function revokeShare(shareId) {
  const { data } = await api.post(`/shares/${shareId}/revoke/`);
  return data;
}

/** active | revoked | expired | used_up, from what the owner's list returns. */
export function shareStatus(share, now = new Date()) {
  if (!share.is_active) return "revoked";
  if (share.expires_at && new Date(share.expires_at) <= now) return "expired";
  if (share.max_downloads != null && share.download_count >= share.max_downloads) return "used_up";
  return "active";
}

// Public share page: publicApi never sends a token, even if the visitor is logged in.
export async function getPublicShare(token) {
  const { data } = await publicApi.get(`/public/${encodeURIComponent(token)}/`);
  return data;
}

export async function downloadPublicShare(token, password) {
  const body = password ? { password } : {};
  const { data } = await publicApi.post(`/public/${encodeURIComponent(token)}/download/`, body);
  return data.url;
}
