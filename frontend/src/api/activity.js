import { api } from "./client";

export const PAGE_SIZE = 20;

/** One page of activity: { count, next, previous, results }. Newest first. */
export async function fetchActivity(page = 1) {
  const { data } = await api.get("/activity/", { params: { page, page_size: PAGE_SIZE } });
  return data;
}

export const EVENT_LABELS = {
  upload: "Uploaded",
  download: "Downloaded",
  delete: "Deleted",
  share_created: "Created a share link",
  share_revoked: "Revoked a share link",
  share_download: "Downloaded through a share link",
  share_password_failed: "Wrong password on a share link",
};
