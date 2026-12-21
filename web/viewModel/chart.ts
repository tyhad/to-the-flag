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

export interface ChartBounds {
  width: number;
  height: number;
  padding?: ChartPadding;
  invertY?: boolean;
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
  points: readonly { x: number; y: number }[];
}

export interface LineSeriesGeometry {
  plot: PlotRect;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
  series: {
    id: string;
    label: string;
    color: string;
    polylinePoints: string;
    circles: { cx: number; cy: number; x: number; y: number }[];
  }[];
}

export function buildLineSeriesGeometry(
  series: readonly LineSeriesInput[],
  opts: ChartBounds,
): LineSeriesGeometry {
  const plot = makePlot(opts);
  const allXs = series.flatMap((s) => s.points.map((p) => p.x));
  const allYs = series.flatMap((s) => s.points.map((p) => p.y));

  const xMin = allXs.length > 0 ? Math.min(...allXs) : 0;
  const xMax = allXs.length > 0 ? Math.max(...allXs) : 1;
  const [yMin, yMax] = expandDomain(allYs, 0.1);

  const xScale = linearScale([xMin, xMax], [plot.x, plot.x + plot.width]);
  const yScale = opts.invertY
    ? linearScale([yMin, yMax], [plot.y, plot.y + plot.height])
    : linearScale([yMin, yMax], [plot.y + plot.height, plot.y]);

  const xTicks = niceTicks(xMin, xMax, 5).map((value) => ({ value, pos: xScale(value) }));
  const yTicks = niceTicks(yMin, yMax, 4).map((value) => ({ value, pos: yScale(value) }));

  return {
    plot,
    xTicks,
    yTicks,
    series: series.map((s) => {
      const circles = s.points.map((p) => ({
        cx: xScale(p.x),
        cy: yScale(p.y),
        x: p.x,
        y: p.y,
      }));
      return {
        id: s.id,
        label: s.label,
        color: s.color,
        polylinePoints: circles.map((c) => `${c.cx.toFixed(1)},${c.cy.toFixed(1)}`).join(" "),
        circles,
      };
    }),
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
}

export interface StintBarWindowInput {
  stopIndex: number;
  optimalLap: number;
  minLap: number;
  maxLap: number;
}

export interface StintBarGeometry {
  segments: { compound: string; laps: number; x: number; width: number; color: string }[];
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
