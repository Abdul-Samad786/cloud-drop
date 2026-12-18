import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

/*
 * Node 25+ (CI uses the current LTS, Node 26) has its own built-in `localStorage`
 * global. Without `--localstorage-file` it is unusable, and because it already exists
 * on the global object it hides the working, browser-like `localStorage` that jsdom
 * provides. Node 20 has no such global, which is why this only failed in CI.
 * Put jsdom's real Storage back so tests behave like a browser on every Node version.
 */
const jsdomStorage = globalThis.jsdom?.window?.localStorage;
if (jsdomStorage && globalThis.localStorage !== jsdomStorage) {
  Object.defineProperty(globalThis, "localStorage", {
    value: jsdomStorage,
    configurable: true,
    writable: true,
  });
}
if (typeof globalThis.localStorage?.getItem !== "function") {
  throw new Error("Test setup: no usable localStorage (jsdom environment not active?)");
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});
