import axios from "axios";
import { goTo } from "../lib/navigation";
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from "./tokens";

/**
 * Three separate Axios instances, on purpose:
 *  - api:          our backend, sends the access token and refreshes it on 401
 *  - publicApi:    our backend, never sends a token (login, register, public share page)
 *  - s3Client:     Amazon S3 presigned uploads; must never carry our Authorization header
 * refreshClient is internal: a bare instance so the refresh call itself cannot recurse
 * through the 401 interceptor.
 */
export const api = axios.create({ baseURL: "/api" });
export const publicApi = axios.create({ baseURL: "/api" });
export const s3Client = axios.create();
export const refreshClient = axios.create({ baseURL: "/api" });

// Called when the session cannot be recovered. The app swaps this for a router
// navigation; the default is a full page load so it also works outside React.
let onAuthFailure = () => goTo("/login");
export function setAuthFailureHandler(handler) {
  onAuthFailure = handler;
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// One refresh at a time: every request that gets a 401 while a refresh is running
// awaits the same promise instead of starting its own.
let refreshPromise = null;

export function refreshAccessToken() {
  if (!refreshPromise) {
    const refresh = getRefreshToken();
    refreshPromise = (
      refresh
        ? refreshClient.post("/auth/token/refresh/", { refresh })
        : Promise.reject(new Error("No refresh token"))
    )
      .then(({ data }) => {
        // The backend does not rotate refresh tokens today; store one if it ever does.
        setTokens({ access: data.access, refresh: data.refresh });
        return data.access;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    if (error.response?.status !== 401 || !original || original._retried) {
      return Promise.reject(error);
    }
    original._retried = true; // retry the original request at most once
    try {
      const access = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${access}`;
      return api(original);
    } catch {
      clearTokens();
      onAuthFailure();
      return Promise.reject(error);
    }
  },
);

/** Best human-readable message from a DRF error response. */
export function errorMessage(error, fallback = "Something went wrong. Please try again.") {
  const data = error?.response?.data;
  if (!error?.response) return "Cannot reach the server. Check your connection.";
  if (typeof data === "string" || !data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  const first = Object.values(data)[0];
  if (Array.isArray(first) && first.length) return String(first[0]);
  return fallback;
}

/** DRF field errors as { field: "first message" }. */
export function fieldErrors(error) {
  const data = error?.response?.data;
  if (!data || typeof data !== "object") return {};
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, v]) => Array.isArray(v))
      .map(([k, v]) => [k, String(v[0])]),
  );
}
