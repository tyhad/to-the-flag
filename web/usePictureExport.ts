import { useCallback, useState } from "react";

/** Shared button and select styles across the four PNG export controls (DESIGN.md tokens). */
export const EXPORT_BTN = "type-label h-8 rounded-control border px-3 disabled:cursor-not-allowed";
export const EXPORT_BTN_PLAIN = `${EXPORT_BTN} border-line text-text-2 hover:border-accent-hover disabled:text-text-3 disabled:hover:border-line aria-disabled:cursor-not-allowed aria-disabled:text-text-3 aria-disabled:hover:border-line`;
export const EXPORT_BTN_PRIMARY = `${EXPORT_BTN} border-accent-fill bg-accent-fill text-text hover:bg-accent-fill-hover disabled:border-line disabled:bg-s2 disabled:text-text-3`;
export const EXPORT_SELECT = "type-body h-8 min-w-0 rounded-control border border-line bg-s2 px-2 text-text";

export interface PictureExportState {
  exporting: boolean;
  error: string | null;
  notice: string | null;
  run: (task: () => Promise<void>, successMessage?: string) => Promise<void>;
  clearFeedback: () => void;
}

/** Shared async state machine for PNG card exports (error reporting + success confirmation). */
export function usePictureExport(): PictureExportState {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = useCallback(async (task: () => Promise<void>, successMessage = "Picture exported.") => {
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      await task();
      setNotice(successMessage);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not make the picture. Your browser may have blocked it.",
      );
    } finally {
      setExporting(false);
    }
  }, []);

  const clearFeedback = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  return { exporting, error, notice, run, clearFeedback };
}
