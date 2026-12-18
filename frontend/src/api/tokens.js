/**
 * The only module that touches stored JWTs.
 *
 * Trade-off: tokens live in localStorage so they survive a page reload. Any JavaScript
 * running on this origin can read localStorage, so a single XSS bug would let an attacker
 * steal both tokens (the refresh token is valid for a day). React escapes rendered text,
 * we never use dangerouslySetInnerHTML, and the access token only lives 15 minutes, which
 * limits the damage but does not remove it.
 *
 * Production alternative: have the backend set the refresh token (or both) in an
 * httpOnly, Secure, SameSite cookie that JavaScript cannot read, keep the short-lived
 * access token in memory only, and add CSRF protection for cookie-authenticated requests.
 */
const ACCESS_KEY = "clouddrop.access";
const REFRESH_KEY = "clouddrop.refresh";

function read(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage disabled (private mode, blocked site data)
  }
}

function write(key, value) {
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore: the user simply stays logged out
  }
}

export function getAccessToken() {
  return read(ACCESS_KEY);
}

export function getRefreshToken() {
  return read(REFRESH_KEY);
}

export function setTokens({ access, refresh }) {
  if (access !== undefined) write(ACCESS_KEY, access);
  if (refresh !== undefined) write(REFRESH_KEY, refresh);
}

export function clearTokens() {
  write(ACCESS_KEY, null);
  write(REFRESH_KEY, null);
}

export function isLoggedIn() {
  return Boolean(getAccessToken() || getRefreshToken());
}
