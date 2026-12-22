/**
 * Pure view-model helpers for the PNG export card theme ("dark" | "light").
 * Mirrors the keyboard and persistence pattern of web/viewModel/titleInfo.ts.
 */
export type ExportTheme = "dark" | "light";

export const EXPORT_THEMES: readonly ExportTheme[] = ["dark", "light"];

export const EXPORT_THEME_LABELS: Record<ExportTheme, string> = {
  dark: "Dark",
  light: "Light",
};

export const EXPORT_THEME_HINTS: Record<ExportTheme, string> = {
  dark: "Dark Pitwall social card.",
  light: "Paddock Light editorial social card.",
};

export const EXPORT_THEME_STORAGE_KEY = "ttf:export-theme";

/** Parses a stored value into a valid ExportTheme, defaulting to "dark". */
export function parseExportTheme(raw: string | null | undefined): ExportTheme {
  return raw === "light" ? "light" : "dark";
}

/** Filename suffix for light mode so Dark and Light carousel exports never overwrite each other. */
export function themeFilenameSuffix(theme: ExportTheme): string {
  return theme === "light" ? "-light" : "";
}
