import { useRef, type KeyboardEvent } from "react";
import { nextRadioOption } from "../viewModel/radio";

export interface SegmentedRadioOption<T extends string> {
  id: T;
  label: string;
  hint?: string;
}

interface SegmentedRadioProps<T extends string> {
  options: readonly SegmentedRadioOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  groupClassName?: string;
  buttonSize?: "sm" | "md";
}

/** Roving-tabindex radio group using DESIGN.md focus ring and tonal selection. */
export function SegmentedRadio<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  groupClassName = "flex gap-1",
  buttonSize = "md",
}: SegmentedRadioProps<T>) {
  const refs = useRef(new Map<T, HTMLButtonElement>());
  const ids = options.map((o) => o.id);
  const sizeClass = buttonSize === "sm" ? "h-7 px-2.5" : "h-8 px-3";

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, from: T) {
    const next = nextRadioOption(ids, from, event.key);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    refs.current.get(next)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={groupClassName}
    >
      {options.map((option) => {
        const selected = option.id === value;
        const look = selected
          ? "border-accent bg-s2 text-text"
          : "border-transparent text-text-2 hover:border-accent-hover";
        return (
          <button
            key={option.id}
            ref={(node) => {
              if (node) refs.current.set(option.id, node);
              else refs.current.delete(option.id);
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            title={option.hint}
            onClick={() => onChange(option.id)}
            onKeyDown={(event) => onKeyDown(event, option.id)}
            className={`type-label ${sizeClass} rounded-control border ${look}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
