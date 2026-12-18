import { beforeEach, describe, expect, it } from "vitest";
import { authHeader, fakeAdapter } from "../test/fakeAdapter";
import { api, s3Client } from "./client";
import { UploadError, uploadFile } from "./files";
import { setTokens } from "./tokens";

const S3_URL = "https://clouddrop-test.s3.ap-southeast-2.amazonaws.com/";
const FIELDS = {
  key: "users/1/f1",
  "Content-Type": "text/plain",
  policy: "cG9saWN5",
  "x-amz-algorithm": "AWS4-HMAC-SHA256",
  "x-amz-signature": "sig",
};

const textFile = () => new File(["hello"], "hello.txt", { type: "text/plain" });

let order;
let backend;

function useBackend(ticketResponse = { status: 201, data: { file: { id: "f1" }, upload: { url: S3_URL, fields: FIELDS } } }) {
  backend = fakeAdapter((config) => {
    if (config.url === "/files/upload-url/") {
      order.push("ticket");
      return ticketResponse;
    }
    if (config.url === "/files/f1/confirm/") {
      order.push("confirm");
      return { data: { id: "f1", status: "ready" } };
    }
    return { status: 404 };
  });
  api.defaults.adapter = backend.adapter;
}

function useS3(handler) {
  const s3 = fakeAdapter((config) => {
    order.push("s3");
    return handler(config);
  });
  s3Client.defaults.adapter = s3.adapter;
  return s3;
}

beforeEach(() => {
  order = [];
  setTokens({ access: "secret-access", refresh: "r" });
});

describe("uploadFile", () => {
  it("requests a ticket, uploads to S3, then confirms, in that order", async () => {
    useBackend();
    useS3((config) => {
      config.onUploadProgress?.({ loaded: 2, total: 5 });
      config.onUploadProgress?.({ loaded: 5, total: 5 });
      return { status: 204 };
    });
    const progress = [];

    const result = await uploadFile(textFile(), { onProgress: (p) => progress.push(p) });

    expect(order).toEqual(["ticket", "s3", "confirm"]);
    expect(result.status).toBe("ready");
    expect(progress).toEqual([40, 100]);
    expect(JSON.parse(backend.calls[0].data)).toEqual({ name: "hello.txt", size: 5, content_type: "text/plain" });
    expect(authHeader(backend.calls[0])).toBe("Bearer secret-access");
  });

  it("sends every signed field first, the file last, and no Authorization header to S3", async () => {
    useBackend();
    const s3 = useS3(() => ({ status: 204 }));

    await uploadFile(textFile());

    const request = s3.calls[0];
    expect(request.url).toBe(S3_URL);
    expect(authHeader(request)).toBeUndefined();
    const form = request.data;
    expect(form).toBeInstanceOf(FormData);
    const keys = [...form.keys()];
    expect(keys).toEqual([...Object.keys(FIELDS), "file"]);
    expect(form.get("file").name).toBe("hello.txt");
    expect(form.get("x-amz-signature")).toBe("sig");
  });

  it("does NOT call confirm when S3 rejects the upload", async () => {
    useBackend();
    useS3(() => ({ status: 403, data: "<Error><Code>AccessDenied</Code></Error>" }));

    const error = await uploadFile(textFile()).catch((e) => e);

    expect(error).toBeInstanceOf(UploadError);
    expect(error.kind).toBe("s3");
    expect(error.message).toMatch(/storage failed/i);
    expect(order).toEqual(["ticket", "s3"]);
  });

  it("does NOT call confirm when S3 is unreachable", async () => {
    useBackend();
    useS3(() => ({ network: true }));

    await expect(uploadFile(textFile())).rejects.toMatchObject({ kind: "s3" });
    expect(order).toEqual(["ticket", "s3"]);
  });

  it("explains a quota error and never contacts S3", async () => {
    useBackend({
      status: 400,
      data: { detail: "Storage quota exceeded.", quota_bytes: 10 * 1024 * 1024, used_bytes: 9 * 1024 * 1024 },
    });
    useS3(() => ({ status: 204 }));

    const error = await uploadFile(textFile()).catch((e) => e);
    expect(error.kind).toBe("quota");
    expect(error.message).toBe("Not enough storage left: 1 MB free.");
    expect(order).toEqual(["ticket"]);
  });

  it("explains a too-large error from the server", async () => {
    useBackend({ status: 400, data: { size: ["File exceeds the maximum size of 52428800 bytes."] } });
    useS3(() => ({ status: 204 }));

    await expect(uploadFile(textFile())).rejects.toMatchObject({
      kind: "too_large",
      message: "File exceeds the maximum size of 52428800 bytes.",
    });
    expect(order).toEqual(["ticket"]);
  });

  it("stops too-large and empty files before any request", async () => {
    useBackend();
    useS3(() => ({ status: 204 }));

    await expect(uploadFile(textFile(), { maxFileSize: 3 })).rejects.toMatchObject({ kind: "too_large" });
    await expect(uploadFile(new File([], "empty.txt"))).rejects.toMatchObject({ kind: "empty" });
    expect(order).toEqual([]);
  });

  it("uses a generic content type when the browser gives none", async () => {
    useBackend();
    useS3(() => ({ status: 204 }));
    await uploadFile(new File(["abc"], "data.bin"));
    expect(JSON.parse(backend.calls[0].data).content_type).toBe("application/octet-stream");
  });
});
