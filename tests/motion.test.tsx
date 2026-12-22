import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Collapsible } from "../web/components/Collapsible";
import {
  EASING_OUT_EXPO,
  LAYOUT_FLIP_MS,
  PANEL_MS,
  VIEW_MS,
  prefersReducedMotion,
  tabDirection,
  tweenValue,
} from "../web/motion";

describe("motion helpers", () => {
  test("tabDirection returns forward, backward, or neutral", () => {
    expect(tabDirection(0, 2)).toBe(1);
    expect(tabDirection(3, 1)).toBe(-1);
    expect(tabDirection(1, 1)).toBe(0);
    expect(tabDirection(-1, 2)).toBe(0);
    expect(tabDirection(2, -1)).toBe(0);
  });

  test("timing constants stay crisp (160–280 ms)", () => {
    expect(VIEW_MS).toBeGreaterThanOrEqual(150);
    expect(VIEW_MS).toBeLessThanOrEqual(220);
    expect(PANEL_MS).toBeGreaterThanOrEqual(200);
    expect(PANEL_MS).toBeLessThanOrEqual(280);
    expect(LAYOUT_FLIP_MS).toBeGreaterThanOrEqual(200);
    expect(LAYOUT_FLIP_MS).toBeLessThanOrEqual(300);
    expect(EASING_OUT_EXPO).toContain("cubic-bezier");
  });

  test("tweenValue eases out and clamps negative elapsed time", () => {
    expect(tweenValue(0, 100, -10, 300)).toBe(0);
    expect(tweenValue(0, 100, 300, 300)).toBe(100);
    expect(tweenValue(0, 100, 150, 300)).toBeGreaterThan(75);
  });

  test("prefersReducedMotion returns false safely outside a browser", () => {
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe("Collapsible", () => {
  test("renders children when open and nothing when closed (SSR)", () => {
    const openHtml = renderToStaticMarkup(
      <Collapsible open={true}>
        <p>Panel content</p>
      </Collapsible>,
    );
    expect(openHtml).toContain("Panel content");
    expect(openHtml).toContain("grid-rows-[1fr]");
    expect(openHtml).not.toContain('aria-hidden="true"');

    const closedHtml = renderToStaticMarkup(
      <Collapsible open={false}>
        <button type="button">Hidden control</button>
      </Collapsible>,
    );
    expect(closedHtml).toBe("");
  });
});
