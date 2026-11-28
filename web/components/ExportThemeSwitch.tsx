import { useRef, type KeyboardEvent } from "react";
import {
  EXPORT_THEMES,
  EXPORT_THEME_HINTS,
  EXPORT_THEME_LABELS,
  nextExportTheme,
  type ExportTheme,
} from "../viewModel/exportTheme";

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
  const refs = useRef(new Map<ExportTheme, HTMLButtonElement>());

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, from: ExportTheme) {
    const next = nextExportTheme(from, event.key);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    refs.current.get(next)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Export card theme"
      className="inline-flex h-8 items-center gap-0.5 rounded-control border border-line bg-s0 p-0.5"
    >
      {EXPORT_THEMES.map((option) => {
        const selected = option === theme;
        const look = selected
          ? "border-accent bg-s2 text-text"
          : "border-transparent text-text-2 hover:border-accent-hover";
        return (
          <button
            key={option}
            ref={(node) => {
              if (node) refs.current.set(option, node);
              else refs.current.delete(option);
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            title={EXPORT_THEME_HINTS[option]}
            onClick={() => onChange(option)}
            onKeyDown={(event) => onKeyDown(event, option)}
            className={`type-label h-7 rounded-control border px-2.5 ${look}`}
          >
            {EXPORT_THEME_LABELS[option]}
          </button>
        );
      })}
    </div>
  );
}
