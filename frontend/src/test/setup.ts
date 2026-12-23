import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

// jsdom does not implement modal dialogs or scrolling.
HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
HTMLDialogElement.prototype.close = function close() { this.open = false; };
window.scrollTo = () => undefined;

const localStorageValues = new Map<string, string>();
const localStorageMock: Storage = {
  get length() { return localStorageValues.size; },
  clear: () => localStorageValues.clear(),
  getItem: (key) => localStorageValues.get(key) ?? null,
  key: (index) => [...localStorageValues.keys()][index] ?? null,
  removeItem: (key) => { localStorageValues.delete(key); },
  setItem: (key, value) => { localStorageValues.set(key, String(value)); },
};
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: localStorageMock });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
