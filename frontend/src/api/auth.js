import { api, publicApi } from "./client";
import { clearTokens, setTokens } from "./tokens";

export async function register({ username, email, password }) {
  const { data } = await publicApi.post("/auth/register/", { username, email, password });
  return data;
}

export async function login({ username, password }) {
  // publicApi: a wrong password (401) must not trigger the token-refresh logic.
  const { data } = await publicApi.post("/auth/token/", { username, password });
  setTokens({ access: data.access, refresh: data.refresh });
}

export function logout() {
  clearTokens();
}

export async function fetchMe() {
  const { data } = await api.get("/auth/me/");
  return data; // { username, storage_used }
}
