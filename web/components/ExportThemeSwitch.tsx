import {
  EXPORT_THEMES,
  EXPORT_THEME_HINTS,
  EXPORT_THEME_LABELS,
  type ExportTheme,
} from "../viewModel/exportTheme";
import { SegmentedRadio } from "./SegmentedRadio";

const OPTIONS = EXPORT_THEMES.map((id) => ({
  id,
  label: EXPORT_THEME_LABELS[id],
  hint: EXPORT_THEME_HINTS[id],
}));

/**
 * Compact segmented two-way radio group ("Dark | Light") for PNG export theme selection.
 * Matches TitleInfoSwitch's keyboard behavior, sizing (h-8), and global focus ring.
 */
export function ExportThemeSwitch({
  theme,
  onChange,
}: {
  theme: ExportTheme;
  onChange: (theme: ExportTheme) => void;
}) {
  return (
    <SegmentedRadio
      options={OPTIONS}
      value={theme}
      onChange={onChange}
      ariaLabel="Export card theme"
      groupClassName="inline-flex h-8 items-center gap-0.5 rounded-control border border-line bg-s0 p-0.5"
      buttonSize="sm"
    />
  );
}
