/** Shared runtime type guard and safe browser storage helpers for view-models. */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Minimal `Storage` subset so tests can pass in-memory fakes. */
export interface SimpleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Safe access to `window.localStorage` or `window.sessionStorage`; returns undefined if missing or blocked. */
export function resolveBrowserStorage(kind: "local" | "session" = "local"): Storage | undefined {
  try {
    if (typeof window === "undefined") return undefined;
    const store = kind === "session" ? window.sessionStorage : window.localStorage;
    return store ?? undefined;
  } catch {
    return undefined;
  }
}
