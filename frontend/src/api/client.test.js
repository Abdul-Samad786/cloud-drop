import { beforeEach, describe, expect, it, vi } from "vitest";
import { authHeader, fakeAdapter } from "../test/fakeAdapter";
import { api, publicApi, refreshClient, setAuthFailureHandler } from "./client";
import { getAccessToken, getRefreshToken, setTokens } from "./tokens";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let onAuthFailure;

beforeEach(() => {
  setTokens({ access: "old-access", refresh: "refresh-1" });
  onAuthFailure = vi.fn();
  setAuthFailureHandler(onAuthFailure);
});

/** Backend that accepts only `validToken`. */
function backendAccepting(validToken) {
  return fakeAdapter((config) =>
    authHeader(config) === `Bearer ${validToken}` ? { data: { ok: true, url: config.url } } : { status: 401 },
  );
}

describe("api client token handling", () => {
  it("attaches the stored access token", async () => {
    const backend = backendAccepting("old-access");
    api.defaults.adapter = backend.adapter;
    await api.get("/auth/me/");
    expect(authHeader(backend.calls[0])).toBe("Bearer old-access");
  });

  it("on 401 refreshes once and retries the original request once with the new token", async () => {
    const backend = backendAccepting("new-access");
    const refresh = fakeAdapter(() => ({ data: { access: "new-access" } }));
    api.defaults.adapter = backend.adapter;
    refreshClient.defaults.adapter = refresh.adapter;

    const { data } = await api.get("/files/");

    expect(data.ok).toBe(true);
    expect(refresh.calls).toHaveLength(1);
    expect(refresh.calls[0].url).toBe("/auth/token/refresh/");
    expect(JSON.parse(refresh.calls[0].data)).toEqual({ refresh: "refresh-1" });
    expect(backend.calls.map(authHeader)).toEqual(["Bearer old-access", "Bearer new-access"]);
    expect(getAccessToken()).toBe("new-access");
    expect(getRefreshToken()).toBe("refresh-1"); // not rotated by the backend
    expect(onAuthFailure).not.toHaveBeenCalled();
  });

  it("shares ONE in-flight refresh between concurrent requests", async () => {
    const backend = backendAccepting("new-access");
    const refresh = fakeAdapter(async () => {
      await delay(30); // keep the refresh in flight while the other 401s arrive
      return { data: { access: "new-access" } };
    });
    api.defaults.adapter = backend.adapter;
    refreshClient.defaults.adapter = refresh.adapter;

    const results = await Promise.all([api.get("/a/"), api.get("/b/"), api.get("/c/")]);

    expect(results.map((r) => r.data.url).sort()).toEqual(["/a/", "/b/", "/c/"]);
    expect(refresh.calls).toHaveLength(1);
    expect(backend.calls).toHaveLength(6); // 3 rejected + 3 retried
  });

  it("starts a new refresh later if the access token expires again", async () => {
    let valid = "new-access";
    const backend = fakeAdapter((c) => (authHeader(c) === `Bearer ${valid}` ? { data: {} } : { status: 401 }));
    const refresh = fakeAdapter(() => ({ data: { access: valid } }));
    api.defaults.adapter = backend.adapter;
    refreshClient.defaults.adapter = refresh.adapter;

    await api.get("/one/");
    valid = "newer-access";
    await api.get("/two/");
    expect(refresh.calls).toHaveLength(2);
  });

  it("clears tokens and goes to /login when the refresh fails", async () => {
    api.defaults.adapter = backendAccepting("never").adapter;
    refreshClient.defaults.adapter = fakeAdapter(() => ({ status: 401 })).adapter;

    await expect(api.get("/files/")).rejects.toMatchObject({ response: { status: 401 } });
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(onAuthFailure).toHaveBeenCalled();
  });

  it("goes to /login without calling the server when there is no refresh token", async () => {
    setTokens({ access: "old-access", refresh: null });
    const refresh = fakeAdapter(() => ({ data: { access: "x" } }));
    api.defaults.adapter = backendAccepting("never").adapter;
    refreshClient.defaults.adapter = refresh.adapter;

    await expect(api.get("/files/")).rejects.toBeTruthy();
    expect(refresh.calls).toHaveLength(0);
    expect(onAuthFailure).toHaveBeenCalled();
  });

  it("retries at most once: a 401 on the retry does not refresh again", async () => {
    const backend = backendAccepting("never");
    const refresh = fakeAdapter(() => ({ data: { access: "new-access" } }));
    api.defaults.adapter = backend.adapter;
    refreshClient.defaults.adapter = refresh.adapter;

    await expect(api.get("/files/")).rejects.toMatchObject({ response: { status: 401 } });
    expect(refresh.calls).toHaveLength(1);
    expect(backend.calls).toHaveLength(2);
  });

  it("does not refresh on other errors", async () => {
    const refresh = fakeAdapter(() => ({ data: { access: "x" } }));
    api.defaults.adapter = fakeAdapter(() => ({ status: 500 })).adapter;
    refreshClient.defaults.adapter = refresh.adapter;

    await expect(api.get("/files/")).rejects.toMatchObject({ response: { status: 500 } });
    expect(refresh.calls).toHaveLength(0);
  });

  it("publicApi never sends the token, even when logged in", async () => {
    const backend = fakeAdapter(() => ({ data: {} }));
    publicApi.defaults.adapter = backend.adapter;
    await publicApi.get("/public/abc/");
    expect(authHeader(backend.calls[0])).toBeUndefined();
  });
});
