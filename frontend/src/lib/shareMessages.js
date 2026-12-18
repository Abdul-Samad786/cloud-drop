// The API answers 404 for unknown, expired AND revoked links on purpose (it does not
// reveal which), so the public page says so honestly instead of guessing.
export const MESSAGES = {
  notFound:
    "This link doesn't work. It may never have existed, may have expired, or may have been revoked by its owner. For privacy, CloudDrop doesn't say which.",
  wrongPassword: "That password isn't right. Check it and try again.",
  limitReached: "This link has reached its download limit. Ask the owner for a new link.",
  throttled: "Too many requests from your network. Please wait a minute and try again.",
  generic: "Something went wrong. Please try again.",
  offline: "Cannot reach CloudDrop. Check your connection.",
};

export function messageFor(error) {
  if (!error?.response) return MESSAGES.offline;
  switch (error.response.status) {
    case 404:
      return MESSAGES.notFound;
    case 403:
      return MESSAGES.wrongPassword;
    case 410:
      return MESSAGES.limitReached;
    case 429:
      return MESSAGES.throttled;
    default:
      return MESSAGES.generic;
  }
}
