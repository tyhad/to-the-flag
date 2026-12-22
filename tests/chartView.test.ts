import { describe, expect, test } from "bun:test";
import {
  buildHorizontalBarGeometry,
  buildLineSeriesGeometry,
  buildScatterGeometry,
  buildStintBarGeometry,
  findLineHoverSnapshot,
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

  test("findLineHoverSnapshot snaps to nearest lap, sorts rows, detects band, flips near right edge", () => {
    const geo = buildLineSeriesGeometry(
      [
        {
          id: "ant",
          label: "ANT",
          color: "var(--color-accent)",
          dashed: false,
          points: [
            { x: 1, y: 2, detail: "S" },
            { x: 5, y: 3, detail: "M · Pit" },
            { x: 10, y: 1, detail: "H" },
          ],
        },
        {
          id: "ver",
          label: "VER",
          color: "var(--color-yellow)",
          dashed: true,
          points: [
            { x: 1, y: 1, detail: "M" },
            { x: 5, y: 1, detail: "M" },
            { x: 10, y: 2, detail: "H" },
          ],
        },
      ],
      { width: 400, height: 200, invertY: true, xDomain: [1, 10], yDomain: [1, 4] },
      [{ id: "sc-1", xStart: 4, xEnd: 6, label: "SC", color: "var(--color-yellow)" }],
    );

    // Outside plot returns null.
    expect(findLineHoverSnapshot(geo, 0, 400)).toBeNull();
    expect(findLineHoverSnapshot(geo, 400, 400)).toBeNull();

    // Near lap 5 snaps to x=5, detects SC band, sorts ascending (P1 before P3).
    const lap5Cx = geo.series[0]!.circles[1]!.cx;
    const snap5 = findLineHoverSnapshot(geo, lap5Cx + 3, 400);
    expect(snap5).not.toBeNull();
    expect(snap5!.x).toBe(5);
    expect(snap5!.band?.label).toBe("SC");
    expect(snap5!.flipLeft).toBe(false);
    expect(snap5!.rows.map((r) => r.label)).toEqual(["VER", "ANT"]);
    expect(snap5!.rows[1]!.detail).toBe("M · Pit");

    // Near lap 10 flips tooltip to the left.
    const lap10Cx = geo.series[0]!.circles[2]!.cx;
    const snap10 = findLineHoverSnapshot(geo, lap10Cx, 400);
    expect(snap10!.x).toBe(10);
    expect(snap10!.band).toBeNull();
    expect(snap10!.flipLeft).toBe(true);
    expect(snap10!.rows.map((r) => r.label)).toEqual(["ANT", "VER"]);

    // sortAscending: false sorts highest y first (used by cumulative points charts).
    const snap10Desc = findLineHoverSnapshot(geo, lap10Cx, 400, { sortAscending: false });
    expect(snap10Desc!.rows.map((r) => r.label)).toEqual(["VER", "ANT"]);
  });

  test("buildLineSeriesGeometry includes referenceLines in auto Y-domain and plots coordinates", () => {
    const geo = buildLineSeriesGeometry(
      [
        {
          id: "gap",
          label: "VER - LAW",
          color: "var(--color-accent)",
          points: [
            { x: 1, y: -0.5 },
            { x: 2, y: -0.3 },
          ],
        },
      ],
      {
        width: 400,
        height: 200,
        referenceLines: [{ id: "zero", y: 0, label: "0.000s", color: "var(--color-text-2)" }],
      },
    );
    expect(geo.referenceLines.length).toBe(1);
    const ref = geo.referenceLines[0]!;
    expect(ref.value).toBe(0);
    expect(ref.label).toBe("0.000s");
    expect(ref.y).toBeGreaterThanOrEqual(geo.plot.y);
    expect(ref.y).toBeLessThanOrEqual(geo.plot.y + geo.plot.height);
    // Zero sits above negative points (smaller SVG y) when not inverted.
    expect(ref.y).toBeLessThan(geo.series[0]!.circles[0]!.cy);
    expect(ref.y).toBeLessThan(geo.series[0]!.circles[1]!.cy);
  });

  test("findLineHoverSnapshot prefers snapping to non-reference series while returning reference rows", () => {
    const geo = buildLineSeriesGeometry(
      [
        {
          id: "ver",
          label: "VER",
          color: "var(--color-accent)",
          points: [
            { x: 2, y: 92.0 },
            { x: 4, y: 92.2 },
          ],
        },
        {
          id: "fuel",
          label: "Est. fuel",
          color: "var(--color-accent-text)",
          dashed: true,
          isReference: true,
          points: [
            { x: 1, y: 92.1 },
            { x: 2, y: 92.05 },
            { x: 3, y: 92.0 },
            { x: 4, y: 91.95 },
          ],
        },
      ],
      { width: 400, height: 200, xDomain: [1, 4] },
    );

    const lap2Cx = geo.series[0]!.circles[0]!.cx;
    const snap = findLineHoverSnapshot(geo, lap2Cx, 400);
    expect(snap).not.toBeNull();
    expect(snap!.x).toBe(2);
    expect(snap!.rows.filter((r) => !r.isReference).map((r) => r.id)).toEqual(["ver"]);
    expect(snap!.rows.filter((r) => r.isReference).map((r) => r.id)).toEqual(["fuel"]);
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
