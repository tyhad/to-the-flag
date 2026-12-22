import { useMemo, useRef, useState, type MouseEvent } from "react";
import {
  buildLineSeriesGeometry,
  findLineHoverSnapshot,
  type ChartBandInput,
  type ChartReferenceLineInput,
  type LineSeriesInput,
} from "../../viewModel/chart";

interface LineChartProps {
  title: string;
  series: readonly LineSeriesInput[];
  bands?: readonly ChartBandInput[];
  referenceLines?: readonly ChartReferenceLineInput[];
  width?: number;
  height?: number;
  formatX?: (v: number) => string;
  formatHoverX?: (v: number) => string;
  formatY?: (v: number) => string;
  invertY?: boolean;
  xDomain?: [number, number];
  yDomain?: [number, number];
  xTickCount?: number;
  yTickCount?: number;
  showDots?: boolean;
  interactive?: boolean;
  maxTooltipRows?: number;
  sortTooltipDescending?: boolean;
}

export function LineChart({
  title,
  series,
  bands = [],
  referenceLines = [],
  width = 640,
  height = 240,
  formatX = (v) => String(Math.round(v)),
  formatHoverX,
  formatY = (v) => v.toFixed(2),
  invertY = false,
  xDomain,
  yDomain,
  xTickCount,
  yTickCount,
  showDots = true,
  interactive = true,
  maxTooltipRows = 12,
  sortTooltipDescending = false,
}: LineChartProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverSvgX, setHoverSvgX] = useState<number | null>(null);

  const topPadding = bands.length > 0 ? 22 : 14;
  const geo = useMemo(
    () =>
      buildLineSeriesGeometry(
        series,
        {
          width,
          height,
          padding: { top: topPadding, right: 16, bottom: 26, left: 56 },
          invertY,
          xDomain,
          yDomain,
          xTickCount,
          yTickCount,
          referenceLines,
        },
        bands,
      ),
    [series, bands, referenceLines, width, height, topPadding, invertY, xDomain, yDomain, xTickCount, yTickCount],
  );

  const hover = useMemo(
    () =>
      interactive && hoverSvgX !== null
        ? findLineHoverSnapshot(geo, hoverSvgX, width, { sortAscending: !sortTooltipDescending })
        : null,
    [interactive, hoverSvgX, geo, width, sortTooltipDescending],
  );

  function handleMouseMove(e: MouseEvent<SVGSVGElement>) {
    if (!interactive || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    setHoverSvgX(((e.clientX - rect.left) / rect.width) * width);
  }

  function handleMouseLeave() {
    setHoverSvgX(null);
  }

  const xLabelFormatter = formatHoverX ?? formatX;
  const driverRows = hover ? hover.rows.filter((r) => !r.isReference) : [];
  const refRows = hover ? hover.rows.filter((r) => r.isReference) : [];
  const visibleRows = driverRows.slice(0, maxTooltipRows);
  const hiddenCount = Math.max(0, driverRows.length - visibleRows.length);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full select-none"
          role="img"
          aria-label={title}
          onMouseMove={interactive ? handleMouseMove : undefined}
          onMouseLeave={interactive ? handleMouseLeave : undefined}
        >
          {geo.bands.map((b) => (
            <g key={b.id}>
              <rect
                x={b.x}
                y={geo.plot.y}
                width={b.width}
                height={geo.plot.height}
                fill={b.color}
                fillOpacity={0.14}
              >
                <title>{b.label}</title>
              </rect>
              {b.width >= 14 ? (
                <text
                  x={b.x + b.width / 2}
                  y={geo.plot.y - 6}
                  textAnchor="middle"
                  fill={b.color}
                  fontSize={10}
                  fontWeight={600}
                >
                  {b.label}
                </text>
              ) : null}
            </g>
          ))}

          {geo.yTicks.map((t) => (
            <g key={`y-${t.value}`}>
              <line
                x1={geo.plot.x}
                x2={geo.plot.x + geo.plot.width}
                y1={t.pos}
                y2={t.pos}
                stroke="var(--color-line)"
                strokeWidth={1}
                strokeOpacity={0.55}
              />
              <text
                x={geo.plot.x - 8}
                y={t.pos + 4}
                textAnchor="end"
                fill="var(--color-text-3)"
                fontSize={11}
              >
                {formatY(t.value)}
              </text>
            </g>
          ))}

          {geo.xTicks.map((t) => (
            <text
              key={`x-${t.value}`}
              x={t.pos}
              y={geo.plot.y + geo.plot.height + 18}
              textAnchor="middle"
              fill="var(--color-text-3)"
              fontSize={11}
            >
              {formatX(t.value)}
            </text>
          ))}

          {geo.referenceLines.map((r) => (
            <g key={`ref-${r.id}`} pointerEvents="none">
              <line
                x1={geo.plot.x}
                x2={geo.plot.x + geo.plot.width}
                y1={r.y}
                y2={r.y}
                stroke={r.color}
                strokeWidth={1.5}
                strokeDasharray="5 3"
                strokeOpacity={0.9}
              />
              {r.label ? (
                <text
                  x={geo.plot.x + geo.plot.width - 4}
                  y={Math.max(geo.plot.y + 10, r.y - 4)}
                  textAnchor="end"
                  fill={r.color}
                  fontSize={11}
                  fontWeight={600}
                >
                  {r.label}
                </text>
              ) : null}
            </g>
          ))}

          {geo.series.map((s) => (
            <g key={s.id}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth={s.isReference ? 1.5 : 2}
                strokeDasharray={s.isReference ? "6 4" : s.dashed ? "5 3" : undefined}
                strokeOpacity={s.isReference ? 0.85 : 1}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={s.polylinePoints}
              >
                <title>{s.label}</title>
              </polyline>
              {showDots && !s.isReference
                ? s.circles.map((c, idx) => (
                    <circle key={idx} cx={c.cx} cy={c.cy} r={2.5} fill={s.color}>
                      <title>{c.title ?? `${s.label}: (${formatX(c.x)}, ${formatY(c.y)})`}</title>
                    </circle>
                  ))
                : null}
            </g>
          ))}

          {hover ? (
            <g pointerEvents="none">
              <line
                x1={hover.svgX}
                x2={hover.svgX}
                y1={geo.plot.y}
                y2={geo.plot.y + geo.plot.height}
                stroke="var(--color-accent)"
                strokeWidth={1}
                strokeDasharray="3 3"
                strokeOpacity={0.85}
              />
              {hover.rows.map((row) =>
                row.isReference ? (
                  <circle
                    key={`hl-${row.id}`}
                    cx={row.cx}
                    cy={row.cy}
                    r={2.5}
                    fill="var(--color-s0)"
                    stroke={row.color}
                    strokeWidth={1.5}
                  />
                ) : (
                  <circle
                    key={`hl-${row.id}`}
                    cx={row.cx}
                    cy={row.cy}
                    r={3.5}
                    fill={row.color}
                    stroke="var(--color-s0)"
                    strokeWidth={1.5}
                  />
                ),
              )}
            </g>
          ) : null}
        </svg>

        {hover && (visibleRows.length > 0 || refRows.length > 0) ? (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[168px] max-w-[300px] rounded-control border border-line bg-s0/95 px-2.5 py-2"
            style={
              hover.flipLeft
                ? { right: `calc(${((1 - hover.xPct) * 100).toFixed(2)}% + 10px)` }
                : { left: `calc(${(hover.xPct * 100).toFixed(2)}% + 10px)` }
            }
          >
            <div className="mb-1.5 flex items-center justify-between gap-3 border-b border-line/60 pb-1">
              <span className="text-[13px] font-semibold tabular-nums text-text">
                {xLabelFormatter(hover.x)}
              </span>
              {hover.band ? (
                <span
                  className="text-[13px] font-semibold"
                  style={{ color: hover.band.color }}
                >
                  {hover.band.label}
                </span>
              ) : null}
            </div>
            <div className="flex flex-col gap-1">
              {visibleRows.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 text-[13px] leading-tight">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <svg width={14} height={8} aria-hidden="true" className="shrink-0">
                      <line
                        x1={0}
                        x2={14}
                        y1={4}
                        y2={4}
                        stroke={row.color}
                        strokeWidth={2}
                        strokeDasharray={row.dashed ? "4 2" : undefined}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span className="font-semibold text-text">{row.label}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-baseline gap-1.5 tabular-nums">
                    <span className="font-medium text-text">{formatY(row.y)}</span>
                    {row.detail ? (
                      <span className="text-text-3">{row.detail}</span>
                    ) : null}
                  </span>
                </div>
              ))}
              {hiddenCount > 0 ? (
                <p className="pt-0.5 text-[13px] text-text-3">+{hiddenCount} more</p>
              ) : null}
              {refRows.length > 0 ? (
                <div
                  className={`flex flex-col gap-1 ${
                    visibleRows.length > 0 || hiddenCount > 0
                      ? "mt-1 border-t border-line/60 pt-1"
                      : ""
                  }`}
                >
                  {refRows.map((row) => (
                    <div key={row.id} className="flex flex-col gap-0.5 text-[13px] leading-tight">
                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <svg width={14} height={8} aria-hidden="true" className="shrink-0">
                            <line
                              x1={0}
                              x2={14}
                              y1={4}
                              y2={4}
                              stroke={row.color}
                              strokeWidth={1.5}
                              strokeDasharray="4 3"
                              strokeLinecap="round"
                            />
                          </svg>
                          <span className="font-medium text-text-2">Fuel ref (est.)</span>
                        </span>
                        <span className="shrink-0 font-medium tabular-nums text-text-2">
                          {formatY(row.y)}
                        </span>
                      </div>
                      {row.detail ? (
                        <span className="pl-[20px] tabular-nums text-text-3">{row.detail}</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {series.length > 0 ? (
        <div className="flex flex-wrap gap-3 text-xs text-text-2">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <svg width={18} height={8} aria-hidden="true" className="shrink-0">
                <line
                  x1={0}
                  x2={18}
                  y1={4}
                  y2={4}
                  stroke={s.color}
                  strokeWidth={2.5}
                  strokeDasharray={s.dashed ? "5 3" : undefined}
                  strokeLinecap="round"
                />
              </svg>
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
