import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** DESIGN.md section 7: rows swap in about 250 ms, numbers tween in about 300 ms. */
export const SWAP_MS = 250;
export const TWEEN_MS = 300;
export const PANEL_MS = 240;
export const VIEW_MS = 180;
export const LAYOUT_FLIP_MS = 260;
export const EASING_OUT_EXPO = "cubic-bezier(0.16, 1, 0.3, 1)";
export const EASING_TIMING = "cubic-bezier(0.2, 0, 0, 1)";

/** Directional hint for tab/view transitions: 1 = forward (right), -1 = back (left), 0 = neutral. */
export function tabDirection(prevIndex: number, nextIndex: number): -1 | 0 | 1 {
  if (prevIndex < 0 || nextIndex < 0 || prevIndex === nextIndex) return 0;
  return nextIndex > prevIndex ? 1 : -1;
}

/** Read at the moment an animation would start, so a changed OS setting applies at once. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * FLIP row swap. Give each row `data-flip-id`. After every render, rows whose position changed
 * slide from their old place to the new one. A row seen for the first time does not animate,
 * and nothing animates with reduced motion.
 */
export function useFlip(listRef: RefObject<HTMLElement | null>): void {
  const previous = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-flip-id]"));
    const next = new Map<string, number>();
    for (const row of rows) next.set(row.dataset.flipId ?? "", row.offsetTop);

    if (!prefersReducedMotion()) {
      for (const row of rows) {
        const id = row.dataset.flipId ?? "";
        const before = previous.current.get(id);
        const after = next.get(id);
        if (before === undefined || after === undefined || before === after) continue;
        row.animate([{ transform: `translateY(${before - after}px)` }, { transform: "translateY(0)" }], {
          duration: SWAP_MS,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        });
      }
    }
    previous.current = next;
  });
}

/**
 * 2D FLIP transition for layout-reordering cards (such as swappable charts in Weekend -> Race).
 * Measures `getBoundingClientRect()` of `[data-flip-id]` descendants and animates transform + scale
 * whenever `triggerKey` changes. Never animates on initial mount or with reduced motion.
 */
export function useLayoutFlip(containerRef: RefObject<HTMLElement | null>, triggerKey: string | number): void {
  const prevRects = useRef(new Map<string, DOMRect>());
  const prevTrigger = useRef<string | number>(triggerKey);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const nodes = Array.from(container.querySelectorAll<HTMLElement>("[data-flip-id]"));
    const nextRects = new Map<string, DOMRect>();
    for (const node of nodes) {
      const id = node.dataset.flipId;
      if (id) nextRects.set(id, node.getBoundingClientRect());
    }

    const changed = prevTrigger.current !== triggerKey;
    if (changed && !prefersReducedMotion()) {
      for (const node of nodes) {
        const id = node.dataset.flipId;
        if (!id || typeof node.animate !== "function") continue;
        const before = prevRects.current.get(id);
        const after = nextRects.get(id);
        if (!before || !after || after.width <= 0 || after.height <= 0) continue;

        const dx = before.left - after.left;
        const dy = before.top - after.top;
        const sx = before.width / after.width;
        const sy = before.height / after.height;
        if (
          Math.abs(dx) < 1 &&
          Math.abs(dy) < 1 &&
          Math.abs(sx - 1) < 0.01 &&
          Math.abs(sy - 1) < 0.01
        ) {
          continue;
        }

        for (const anim of node.getAnimations?.() ?? []) anim.cancel();
        node.animate(
          [
            { transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
            { transformOrigin: "top left", transform: "translate(0, 0) scale(1, 1)" },
          ],
          { duration: LAYOUT_FLIP_MS, easing: EASING_OUT_EXPO },
        );
      }
    }

    prevRects.current = nextRects;
    prevTrigger.current = triggerKey;
  }, [containerRef, triggerKey]);
}

/**
 * Directional arrival animation when switching tabs or workspaces.
 * Skips initial mount so the page never runs an entrance animation on load.
 */
export function useViewReveal(
  ref: RefObject<HTMLElement | null>,
  activeKey: string,
  direction: -1 | 0 | 1 = 0,
): void {
  const prevKey = useRef(activeKey);

  useLayoutEffect(() => {
    if (prevKey.current === activeKey) return;
    prevKey.current = activeKey;
    const node = ref.current;
    if (!node || prefersReducedMotion() || typeof node.animate !== "function") return;

    const offsetX = direction === 0 ? 0 : direction * 10;
    const offsetY = direction === 0 ? 4 : 0;
    for (const anim of node.getAnimations?.() ?? []) anim.cancel();
    node.animate(
      [
        { opacity: 0, transform: `translate(${offsetX}px, ${offsetY}px)` },
        { opacity: 1, transform: "translate(0, 0)" },
      ],
      { duration: VIEW_MS, easing: EASING_OUT_EXPO },
    );
  }, [ref, activeKey, direction]);
}

/**
 * The value `elapsed` ms into a tween from `from` to `target`: eased out, whole numbers on the way,
 * exactly `target` at the end. A negative `elapsed` (a frame timestamp slightly earlier than the moment
 * the tween was set up) counts as zero, so the value never leaves the range between start and end.
 */
export function tweenValue(from: number, target: number, elapsed: number, duration: number): number {
  if (duration <= 0 || elapsed >= duration) return target;
  const t = Math.max(0, elapsed) / duration;
  return Math.round(from + (target - from) * (1 - (1 - t) ** 3));
}

/**
 * The number to draw while `target` changes: it eases from the value on screen to the new one.
 * Intermediate values are whole numbers; the last frame is exactly `target` (half points included).
 */
export function useTweenedNumber(target: number, duration: number = TWEEN_MS): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (current.current === target) return;
    if (prefersReducedMotion() || duration <= 0) {
      current.current = target;
      setShown(target);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = now - start;
      const value = tweenValue(from, target, elapsed, duration);
      current.current = value;
      setShown(value);
      if (elapsed < duration) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}
