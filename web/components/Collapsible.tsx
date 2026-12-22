import { useEffect, useState, type ReactNode, type TransitionEvent } from "react";
import { prefersReducedMotion } from "../motion";

interface CollapsibleProps {
  open: boolean;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}

/**
 * Crisp CSS Grid accordion (`grid-rows-[0fr]` <-> `grid-rows-[1fr]`).
 * Unmounts children after closing so closed panels leave no hidden interactive DOM nodes,
 * and marks them `inert` + `aria-hidden` while animating shut.
 */
export function Collapsible({ open, children, className = "", innerClassName = "" }: CollapsibleProps) {
  const [mounted, setMounted] = useState(open);
  const [expanded, setExpanded] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      if (prefersReducedMotion()) {
        setExpanded(true);
        return;
      }
      let innerFrame = 0;
      const outerFrame = requestAnimationFrame(() => {
        innerFrame = requestAnimationFrame(() => {
          setExpanded(true);
        });
      });
      return () => {
        cancelAnimationFrame(outerFrame);
        cancelAnimationFrame(innerFrame);
      };
    }

    setExpanded(false);
    if (prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), 200);
    return () => window.clearTimeout(timer);
  }, [open]);

  function handleTransitionEnd(e: TransitionEvent<HTMLDivElement>) {
    if (!open && e.target === e.currentTarget && e.propertyName === "grid-template-rows") {
      setMounted(false);
    }
  }

  if (!mounted && !open) return null;

  return (
    <div
      onTransitionEnd={handleTransitionEnd}
      aria-hidden={!open || undefined}
      inert={!open || undefined}
      className={`grid transition-[grid-template-rows,opacity] ease-[var(--ease-out-expo)] ${
        expanded ? "grid-rows-[1fr] opacity-100 duration-[220ms]" : "grid-rows-[0fr] opacity-0 duration-[170ms]"
      } ${className}`}
    >
      <div className={`min-h-0 overflow-hidden ${innerClassName}`}>{children}</div>
    </div>
  );
}
