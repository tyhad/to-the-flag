import { describe, expect, test } from "bun:test";
import {
  buildHorizontalBarGeometry,
  buildLineSeriesGeometry,
  buildScatterGeometry,
  buildStintBarGeometry,
  linearScale,
  niceTicks,
} from "../web/viewModel/chart";

describe("web/viewModel/chart", () => {
  test("linearScale maps values and handles degenerate domains safely", () => {
    const s = linearScale([0, 10], [100, 200]);
    expect(s(0)).toBe(100);
    expect(s(5)).toBe(150);
    expect(s(10)).toBe(200);

    const flat = linearScale([5, 5], [10, 90]);
    expect(flat(5)).toBe(50);
  });

  test("niceTicks returns ascending ticks covering range", () => {
    const ticks = niceTicks(0, 10, 4);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]!).toBeGreaterThan(ticks[i - 1]!);
    }
    expect(niceTicks(3, 3)).toEqual([3]);
  });

  test("buildLineSeriesGeometry produces polyline points and ticks", () => {
    const geo = buildLineSeriesGeometry(
      [
        {
          id: "ver",
          label: "VER",
          color: "var(--color-accent)",
          points: [
            { x: 0, y: 90 },
            { x: 5, y: 91 },
          ],
        },
      ],
      { width: 400, height: 200 },
    );
    expect(geo.series.length).toBe(1);
    expect(geo.series[0]!.circles.length).toBe(2);
    expect(geo.series[0]!.polylinePoints.split(" ").length).toBe(2);
    expect(geo.yTicks.length).toBeGreaterThan(0);
    // Higher y value sits closer to top (smaller svg y) when not inverted
    expect(geo.series[0]!.circles[1]!.cy).toBeLessThan(geo.series[0]!.circles[0]!.cy);
  });

  test("buildScatterGeometry maps dots and regression trendlines", () => {
    const geo = buildScatterGeometry(
      [
        { id: "a", label: "A", color: "var(--color-tyre-soft)", x: 90, y: 0.05 },
        { id: "b", label: "B", color: "var(--color-tyre-hard)", x: 91, y: 0.02 },
      ],
      [{ id: "t", color: "var(--color-accent)", slope: -0.03, intercept: 2.75, xMin: 90, xMax: 91 }],
      { width: 400, height: 200 },
    );
    expect(geo.dots.length).toBe(2);
    expect(geo.lines.length).toBe(1);
    expect(geo.lines[0]!.x2).toBeGreaterThan(geo.lines[0]!.x1);
  });

  test("buildStintBarGeometry partitions total width and places pit windows", () => {
    const geo = buildStintBarGeometry(
      [
        { compound: "MEDIUM", laps: 20, color: "var(--color-tyre-medium)" },
        { compound: "HARD", laps: 30, color: "var(--color-tyre-hard)" },
      ],
      [{ stopIndex: 1, optimalLap: 20, minLap: 17, maxLap: 23 }],
      50,
      500,
    );
    expect(geo.segments[0]!.x).toBeCloseTo(0);
    expect(geo.segments[0]!.width).toBeCloseTo(200);
    expect(geo.segments[1]!.x).toBeCloseTo(200);
    expect(geo.segments[1]!.width).toBeCloseTo(300);
    expect(geo.windows[0]!.optimalX).toBeCloseTo(200);
    expect(geo.windows[0]!.x).toBeCloseTo(170);
    expect(geo.windows[0]!.width).toBeCloseTo(60);
  });

  test("buildLineSeriesGeometry supports bands, explicit domains, dashed series, and invertY", () => {
    const geo = buildLineSeriesGeometry(
      [
        {
          id: "ver",
          label: "VER",
          color: "var(--color-accent)",
          dashed: true,
          points: [
            { x: 0, y: 1, title: "Grid P1" },
            { x: 10, y: 5, title: "L10 P5" },
          ],
        },
      ],
      { width: 400, height: 200, invertY: true, xDomain: [0, 10], yDomain: [1, 10] },
      [{ id: "sc-1", xStart: 3, xEnd: 6, label: "SC", color: "var(--color-yellow)" }],
    );
    expect(geo.series[0]!.dashed).toBe(true);
    expect(geo.series[0]!.circles[0]!.title).toBe("Grid P1");
    // Inverted Y: P1 sits near top (smaller svg y) than P5.
    expect(geo.series[0]!.circles[0]!.cy).toBeLessThan(geo.series[0]!.circles[1]!.cy);
    expect(geo.bands.length).toBe(1);
    expect(geo.bands[0]!.label).toBe("SC");
    expect(geo.bands[0]!.width).toBeGreaterThan(0);
  });

  test("buildStintBarGeometry passes optional detail tooltip through", () => {
    const geo = buildStintBarGeometry(
      [{ compound: "SOFT", laps: 14, color: "var(--color-tyre-soft)", detail: "SOFT · L1–L14" }],
      [],
      50,
      500,
    );
    expect(geo.segments[0]!.detail).toBe("SOFT · L1–L14");
  });

  test("buildHorizontalBarGeometry computes percentages cleanly", () => {
    const geo = buildHorizontalBarGeometry([
      { id: "a", label: "A", value: 0.5, displayValue: "+0.500s", color: "var(--color-accent)" },
      { id: "b", label: "B", value: 1.0, displayValue: "+1.000s", color: "var(--color-accent)" },
    ]);
    expect(geo.maxValue).toBe(1.0);
    expect(geo.bars[0]!.widthPct).toBeCloseTo(50);
    expect(geo.bars[1]!.widthPct).toBeCloseTo(100);
  });
});
