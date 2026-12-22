/**
 * Pure SVG chart scales and geometry helpers for the Weekend workspace.
 * Zero DOM dependencies, zero raw hex colors (color strings pass through as CSS token vars).
 */

export interface ChartPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ChartReferenceLineInput {
  id: string;
  y: number;
  label?: string;
  color?: string;
}

export interface ChartBounds {
  width: number;
  height: number;
  padding?: ChartPadding;
  invertY?: boolean;
  xDomain?: [number, number];
  yDomain?: [number, number];
  xTickCount?: number;
  yTickCount?: number;
  referenceLines?: readonly ChartReferenceLineInput[];
}

export interface ChartBandInput {
  id: string;
  xStart: number;
  xEnd: number;
  label: string;
  color: string;
}

export interface PlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AxisTick {
  value: number;
  pos: number;
}

const DEFAULT_PADDING: ChartPadding = { top: 16, right: 16, bottom: 28, left: 48 };

export function linearScale(
  domain: [number, number],
  range: [number, number],
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d0 === d1 || !Number.isFinite(d1 - d0)) {
    return () => (r0 + r1) / 2;
  }
  const ratio = (r1 - r0) / (d1 - d0);
  return (value: number) => r0 + (value - d0) * ratio;
}

export function invertLinearScale(
  pos: number,
  domain: [number, number],
  range: [number, number],
): number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (r0 === r1 || !Number.isFinite(r1 - r0)) {
    return d0;
  }
  return d0 + ((pos - r0) / (r1 - r0)) * (d1 - d0);
}

/**
 * Snaps a dragged endpoint to the nearest valid X in `validXs` while keeping at least
 * two points in the selected range (start < end).
 */
export function snapDragRange(
  validXs: readonly number[],
  currentStart: number,
  currentEnd: number,
  which: "start" | "end",
  targetX: number,
): [number, number] {
  const sorted = [...new Set(validXs)].sort((a, b) => a - b);
  if (sorted.length < 2) return [currentStart, currentEnd];
  const candidates =
    which === "start"
      ? sorted.filter((x) => x < currentEnd)
      : sorted.filter((x) => x > currentStart);
  if (candidates.length === 0) return [currentStart, currentEnd];

  let best = candidates[0]!;
  let bestDist = Math.abs(best - targetX);
  for (let i = 1; i < candidates.length; i++) {
    const x = candidates[i]!;
    const dist = Math.abs(x - targetX);
    if (dist < bestDist) {
      bestDist = dist;
      best = x;
    }
  }
  return which === "start" ? [best, currentEnd] : [currentStart, best];
}

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const span = hi - lo;
  const roughStep = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(roughStep));
  const norm = roughStep / mag;
  let step: number;
  if (norm <= 1) step = 1 * mag;
  else if (norm <= 2) step = 2 * mag;
  else if (norm <= 2.5) step = 2.5 * mag;
  else if (norm <= 5) step = 5 * mag;
  else step = 10 * mag;

  const start = Math.ceil(lo / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= hi + step * 1e-6; v += step) {
    ticks.push(Number(v.toFixed(6)));
  }
  if (ticks.length === 0) return [lo, hi];
  return ticks;
}

function makePlot(opts: ChartBounds): PlotRect {
  const p = opts.padding ?? DEFAULT_PADDING;
  return {
    x: p.left,
    y: p.top,
    width: Math.max(1, opts.width - p.left - p.right),
    height: Math.max(1, opts.height - p.top - p.bottom),
  };
}

function expandDomain(values: number[], padRatio = 0.08): [number, number] {
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return [min - 1, max + 1];
  const pad = (max - min) * padRatio;
  return [min - pad, max + pad];
}

export interface LineSeriesInput {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  isReference?: boolean;
  strokeOpacity?: number;
  strokeWidth?: number;
  hideFromLegend?: boolean;
  hideFromHover?: boolean;
  points: readonly { x: number; y: number; title?: string; detail?: string }[];
}

export interface LineDraggableSegmentInput {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  validXs: readonly number[];
  isEdited?: boolean;
  liveReadout?: string;
}

export interface LineSeriesGeometry {
  plot: PlotRect;
  xDomainResolved: [number, number];
  yDomainResolved: [number, number];
  invertY: boolean;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
  referenceLines: {
    id: string;
    y: number;
    value: number;
    label?: string;
    color: string;
  }[];
  bands: {
    id: string;
    x: number;
    width: number;
    label: string;
    color: string;
  }[];
  series: {
    id: string;
    label: string;
    color: string;
    dashed: boolean;
    isReference: boolean;
    strokeOpacity?: number;
    strokeWidth?: number;
    hideFromLegend: boolean;
    hideFromHover: boolean;
    polylinePoints: string;
    circles: { cx: number; cy: number; x: number; y: number; title?: string; detail?: string }[];
  }[];
}

export interface LineHoverRow {
  id: string;
  label: string;
  color: string;
  dashed: boolean;
  isReference: boolean;
  cx: number;
  cy: number;
  x: number;
  y: number;
  detail?: string;
}

export interface LineHoverSnapshot {
  x: number;
  svgX: number;
  xPct: number;
  flipLeft: boolean;
  band: { label: string; color: string } | null;
  rows: LineHoverRow[];
}

export function buildLineSeriesGeometry(
  series: readonly LineSeriesInput[],
  opts: ChartBounds,
  bands: readonly ChartBandInput[] = [],
): LineSeriesGeometry {
  const plot = makePlot(opts);
  const allXs = series.flatMap((s) => s.points.map((p) => p.x));
  const allYs = series.flatMap((s) => s.points.map((p) => p.y));
  const refInputs = opts.referenceLines ?? [];
  if (!opts.yDomain) {
    for (const r of refInputs) {
      if (Number.isFinite(r.y)) allYs.push(r.y);
    }
  }

  const xMin = opts.xDomain ? opts.xDomain[0] : allXs.length > 0 ? Math.min(...allXs) : 0;
  const xMax = opts.xDomain ? opts.xDomain[1] : allXs.length > 0 ? Math.max(...allXs) : 1;
  const [yMin, yMax] = opts.yDomain ? opts.yDomain : expandDomain(allYs, 0.1);

  const xScale = linearScale([xMin, xMax], [plot.x, plot.x + plot.width]);
  const yScale = opts.invertY
    ? linearScale([yMin, yMax], [plot.y, plot.y + plot.height])
    : linearScale([yMin, yMax], [plot.y + plot.height, plot.y]);

  const xTicks = niceTicks(xMin, xMax, opts.xTickCount ?? 5).map((value) => ({ value, pos: xScale(value) }));
  const yTicks = niceTicks(yMin, yMax, opts.yTickCount ?? 4).map((value) => ({ value, pos: yScale(value) }));

  const yLo = Math.min(yMin, yMax);
  const yHi = Math.max(yMin, yMax);
  const referenceLines = refInputs
    .filter((r) => Number.isFinite(r.y) && r.y >= yLo && r.y <= yHi)
    .map((r) => ({
      id: r.id,
      y: yScale(r.y),
      value: r.y,
      label: r.label,
      color: r.color ?? "var(--color-text-2)",
    }));

  const mappedBands = bands
    .map((b) => {
      const clampedStart = Math.max(xMin, b.xStart);
      const clampedEnd = Math.min(xMax, b.xEnd);
      if (clampedEnd <= clampedStart) return null;
      const x = xScale(clampedStart);
      const width = Math.max(2, xScale(clampedEnd) - x);
      return {
        id: b.id,
        x,
        width,
        label: b.label,
        color: b.color,
      };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null);

  return {
    plot,
    xDomainResolved: [xMin, xMax],
    yDomainResolved: [yMin, yMax],
    invertY: opts.invertY === true,
    xTicks,
    yTicks,
    referenceLines,
    bands: mappedBands,
    series: series.map((s) => {
      const circles = s.points.map((p) => ({
        cx: xScale(p.x),
        cy: yScale(p.y),
        x: p.x,
        y: p.y,
        title: p.title,
        detail: p.detail,
      }));
      return {
        id: s.id,
        label: s.label,
        color: s.color,
        dashed: s.dashed === true,
        isReference: s.isReference === true,
        strokeOpacity: s.strokeOpacity,
        strokeWidth: s.strokeWidth,
        hideFromLegend: s.hideFromLegend === true,
        hideFromHover: s.hideFromHover === true,
        polylinePoints: circles.map((c) => `${c.cx.toFixed(1)},${c.cy.toFixed(1)}`).join(" "),
        circles,
      };
    }),
  };
}

/**
 * Snap a pointer X coordinate (in SVG viewBox units) to the nearest data X
 * and collect sorted per-series values + any active neutralization band.
 */
export function findLineHoverSnapshot(
  geo: LineSeriesGeometry,
  svgX: number,
  svgWidth: number,
  opts?: { sortAscending?: boolean },
): LineHoverSnapshot | null {
  if (
    !Number.isFinite(svgX) ||
    svgX < geo.plot.x - 8 ||
    svgX > geo.plot.x + geo.plot.width + 8
  ) {
    return null;
  }

  let bestX: number | null = null;
  let bestCx = 0;
  let bestDist = Infinity;

  const hoverable = geo.series.filter((s) => !s.hideFromHover);
  const hasPrimary = hoverable.some((s) => !s.isReference && s.circles.length > 0);
  const snapSeries = hasPrimary ? hoverable.filter((s) => !s.isReference) : hoverable;

  for (const s of snapSeries) {
    for (const c of s.circles) {
      const dist = Math.abs(c.cx - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        bestX = c.x;
        bestCx = c.cx;
      }
    }
  }

  if (bestX === null) return null;

  const rows: LineHoverRow[] = [];
  for (const s of hoverable) {
    const match = s.circles.find((c) => c.x === bestX);
    if (!match) continue;
    rows.push({
      id: s.id,
      label: s.label,
      color: s.color,
      dashed: s.dashed,
      isReference: s.isReference,
      cx: match.cx,
      cy: match.cy,
      x: match.x,
      y: match.y,
      detail: match.detail,
    });
  }

  const sortAsc = opts?.sortAscending !== false;
  rows.sort((a, b) => (sortAsc ? a.y - b.y : b.y - a.y));

  const activeBand =
    geo.bands.find((b) => bestCx >= b.x && bestCx <= b.x + b.width) ?? null;
  const xPct = Math.min(1, Math.max(0, bestCx / Math.max(1, svgWidth)));

  return {
    x: bestX,
    svgX: bestCx,
    xPct,
    flipLeft: xPct > 0.62,
    band: activeBand ? { label: activeBand.label, color: activeBand.color } : null,
    rows,
  };
}

export interface ScatterPointInput {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
}

export interface TrendlineInput {
  id: string;
  color: string;
  slope: number;
  intercept: number;
  xMin: number;
  xMax: number;
}

export interface ScatterGeometry {
  plot: PlotRect;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
  dots: { id: string; label: string; color: string; cx: number; cy: number; x: number; y: number }[];
  lines: { id: string; color: string; x1: number; y1: number; x2: number; y2: number }[];
}

export function buildScatterGeometry(
  points: readonly ScatterPointInput[],
  trendlines: readonly TrendlineInput[],
  opts: ChartBounds,
): ScatterGeometry {
  const plot = makePlot(opts);
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  for (const l of trendlines) {
    xs.push(l.xMin, l.xMax);
    ys.push(l.intercept + l.slope * l.xMin, l.intercept + l.slope * l.xMax);
  }
  const [xMin, xMax] = expandDomain(xs, 0.08);
  const [yMin, yMax] = expandDomain(ys, 0.12);

  const xScale = linearScale([xMin, xMax], [plot.x, plot.x + plot.width]);
  const yScale = opts.invertY
    ? linearScale([yMin, yMax], [plot.y, plot.y + plot.height])
    : linearScale([yMin, yMax], [plot.y + plot.height, plot.y]);

  return {
    plot,
    xTicks: niceTicks(xMin, xMax, 5).map((value) => ({ value, pos: xScale(value) })),
    yTicks: niceTicks(yMin, yMax, 4).map((value) => ({ value, pos: yScale(value) })),
    dots: points.map((p) => ({
      id: p.id,
      label: p.label,
      color: p.color,
      cx: xScale(p.x),
      cy: yScale(p.y),
      x: p.x,
      y: p.y,
    })),
    lines: trendlines.map((l) => ({
      id: l.id,
      color: l.color,
      x1: xScale(l.xMin),
      y1: yScale(l.intercept + l.slope * l.xMin),
      x2: xScale(l.xMax),
      y2: yScale(l.intercept + l.slope * l.xMax),
    })),
  };
}

export interface StintBarSegmentInput {
  compound: string;
  laps: number;
  color: string;
  detail?: string;
}

export interface StintBarWindowInput {
  stopIndex: number;
  optimalLap: number;
  minLap: number;
  maxLap: number;
}

export interface StintBarGeometry {
  segments: { compound: string; laps: number; x: number; width: number; color: string; detail?: string }[];
  windows: {
    stopIndex: number;
    x: number;
    width: number;
    optimalX: number;
    minLap: number;
    maxLap: number;
    optimalLap: number;
  }[];
}

export function buildStintBarGeometry(
  stints: readonly StintBarSegmentInput[],
  pitWindows: readonly StintBarWindowInput[],
  totalLaps: number,
  width: number,
): StintBarGeometry {
  const safeTotal = Math.max(1, totalLaps);
  const scale = linearScale([0, safeTotal], [0, Math.max(1, width)]);

  let cursor = 0;
  const segments = stints.map((s) => {
    const x = scale(cursor);
    const next = cursor + Math.max(0, s.laps);
    const w = Math.max(0, scale(next) - x);
    cursor = next;
    return {
      compound: s.compound,
      laps: s.laps,
      x,
      width: w,
      color: s.color,
      detail: s.detail,
    };
  });

  const windows = pitWindows.map((pw) => {
    const x = scale(Math.max(0, pw.minLap));
    const endX = scale(Math.min(safeTotal, pw.maxLap));
    return {
      stopIndex: pw.stopIndex,
      x,
      width: Math.max(2, endX - x),
      optimalX: scale(Math.min(safeTotal, Math.max(0, pw.optimalLap))),
      minLap: pw.minLap,
      maxLap: pw.maxLap,
      optimalLap: pw.optimalLap,
    };
  });

  return { segments, windows };
}

export interface HorizontalBarInput {
  id: string;
  label: string;
  value: number;
  displayValue: string;
  color: string;
  stripColor?: string;
}

export interface HorizontalBarGeometry {
  maxValue: number;
  bars: (HorizontalBarInput & { widthPct: number })[];
}

export function buildHorizontalBarGeometry(
  items: readonly HorizontalBarInput[],
  opts?: { maxValue?: number },
): HorizontalBarGeometry {
  const computedMax = items.length > 0 ? Math.max(...items.map((i) => Math.max(0, i.value))) : 1;
  const maxValue = Math.max(opts?.maxValue ?? computedMax, 1e-6);
  return {
    maxValue,
    bars: items.map((item) => ({
      ...item,
      widthPct: Math.min(100, Math.max(0, (Math.max(0, item.value) / maxValue) * 100)),
    })),
  };
}
