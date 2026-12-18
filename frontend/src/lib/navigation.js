/** Full-page navigation (e.g. to a signed S3 URL). Its own module so tests can mock it. */
export function goTo(url) {
  window.location.assign(url);
}
