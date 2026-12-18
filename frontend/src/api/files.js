import { api, s3Client } from "./client";

export async function listFiles() {
  const { data } = await api.get("/files/");
  return data;
}

export async function deleteFile(id) {
  await api.delete(`/files/${id}/`);
}

export async function getDownloadUrl(id) {
  const { data } = await api.get(`/files/${id}/download-url/`);
  return data.url;
}

/** An upload failure with a `kind` the UI can turn into a specific message. */
export class UploadError extends Error {
  constructor(kind, message, cause) {
    super(message);
    this.name = "UploadError";
    this.kind = kind; // "too_large" | "empty" | "quota" | "rejected" | "s3" | "confirm"
    this.cause = cause;
  }
}

function formatMB(bytes) {
  return `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;
}

/** Build the S3 form: every field the backend signed first, the file LAST (S3 requires it). */
export function buildS3Form(fields, file) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  form.append("file", file);
  return form;
}

/**
 * The three-step upload. Bytes go from the browser straight to S3, never through Django.
 *   1. POST /api/files/upload-url/  -> pending record + presigned POST
 *   2. POST the form to S3            (no Authorization header, progress reported)
 *   3. POST /api/files/<id>/confirm/  -> backend checks the object and marks it ready
 * If step 2 fails, step 3 is NOT called; the pending record is removed later by the
 * backend's cleanup_pending command.
 */
export async function uploadFile(file, { onProgress, maxFileSize } = {}) {
  if (file.size === 0) throw new UploadError("empty", "This file is empty.");
  if (maxFileSize && file.size > maxFileSize) {
    throw new UploadError("too_large", `This file is larger than the ${formatMB(maxFileSize)} limit.`);
  }

  let ticket;
  try {
    const { data } = await api.post("/files/upload-url/", {
      name: file.name,
      size: file.size,
      content_type: file.type || "application/octet-stream",
    });
    ticket = data;
  } catch (error) {
    const body = error.response?.data || {};
    if (body.detail === "Storage quota exceeded.") {
      const free = Math.max(0, (body.quota_bytes ?? 0) - (body.used_bytes ?? 0));
      throw new UploadError("quota", `Not enough storage left: ${formatMB(free)} free.`, error);
    }
    if (body.size) throw new UploadError("too_large", String(body.size[0]), error);
    const message = body.detail || Object.values(body)[0]?.[0] || "The server refused this upload.";
    throw new UploadError("rejected", String(message), error);
  }

  try {
    await s3Client.post(ticket.upload.url, buildS3Form(ticket.upload.fields, file), {
      onUploadProgress: (event) => {
        if (onProgress && event.total) onProgress(Math.round((event.loaded / event.total) * 100));
      },
    });
  } catch (error) {
    throw new UploadError("s3", "Uploading to storage failed. Nothing was saved; please try again.", error);
  }

  try {
    const { data } = await api.post(`/files/${ticket.file.id}/confirm/`);
    return data;
  } catch (error) {
    const detail = error.response?.data?.detail;
    throw new UploadError("confirm", detail || "The upload could not be confirmed.", error);
  }
}
