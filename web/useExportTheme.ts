import { useEffect, useState } from "react";
import {
  EXPORT_THEME_STORAGE_KEY,
  parseExportTheme,
  type ExportTheme,
} from "./viewModel/exportTheme";

const listeners = new Set<(theme: ExportTheme) => void>();

function readStoredTheme(): ExportTheme {
  try {
    return parseExportTheme(localStorage.getItem(EXPORT_THEME_STORAGE_KEY));
  } catch {
    return "dark";
  }
}

function writeStoredTheme(theme: ExportTheme): void {
  try {
    localStorage.setItem(EXPORT_THEME_STORAGE_KEY, theme);
  } catch {
    // Private browsing or storage disabled: in-memory state still works.
  }
}

/**
 * Shared Dark / Light export theme hook synced across all four export blocks via localStorage
 * and an in-memory subscriber set so changing it anywhere updates all export controls.
 */
export function useExportTheme(): [ExportTheme, (next: ExportTheme) => void] {
  const [theme, setTheme] = useState<ExportTheme>(() => readStoredTheme());

  useEffect(() => {
    listeners.add(setTheme);
    return () => {
      listeners.delete(setTheme);
    };
  }, []);

  function updateTheme(next: ExportTheme) {
    writeStoredTheme(next);
    for (const notify of listeners) notify(next);
  }

  return [theme, updateTheme];
}
