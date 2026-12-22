import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import {
  buildLineSeriesGeometry,
  findLineHoverSnapshot,
  invertLinearScale,
  linearScale,
  snapDragRange,
  type ChartBandInput,
  type ChartReferenceLineInput,
  type LineDraggableSegmentInput,
  type LineSeriesInput,
} from "../../viewModel/chart";

interface LineChartProps {
  title: string;
  series: readonly LineSeriesInput[];
  bands?: readonly ChartBandInput[];
  referenceLines?: readonly ChartReferenceLineInput[];
  draggableSegments?: readonly LineDraggableSegmentInput[];
  onChangeSegmentRange?: (id: string, startX: number, endX: number) => void;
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
  draggableSegments = [],
  onChangeSegmentRange,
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
  const [dragState, setDragState] = useState<{
    id: string;
    which: "start" | "end";
    pointerId: number;
  } | null>(null);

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

  const xScaleFn = useMemo(
    () => linearScale(geo.xDomainResolved, [geo.plot.x, geo.plot.x + geo.plot.width]),
    [geo.xDomainResolved, geo.plot.x, geo.plot.width],
  );
  const yScaleFn = useMemo(
    () =>
      geo.invertY
        ? linearScale(geo.yDomainResolved, [geo.plot.y, geo.plot.y + geo.plot.height])
        : linearScale(geo.yDomainResolved, [geo.plot.y + geo.plot.height, geo.plot.y]),
    [geo.invertY, geo.yDomainResolved, geo.plot.y, geo.plot.height],
  );

  const mappedSegments = useMemo(
    () =>
      draggableSegments.map((seg) => ({
        ...seg,
        x1: xScaleFn(seg.startX),
        y1: yScaleFn(seg.startY),
        x2: xScaleFn(seg.endX),
        y2: yScaleFn(seg.endY),
      })),
    [draggableSegments, xScaleFn, yScaleFn],
  );

  const activeDragSegment = dragState
    ? mappedSegments.find((s) => s.id === dragState.id) ?? null
    : null;

  const hover = useMemo(
    () =>
      interactive && !dragState && hoverSvgX !== null
        ? findLineHoverSnapshot(geo, hoverSvgX, width, { sortAscending: !sortTooltipDescending })
        : null,
    [interactive, dragState, hoverSvgX, geo, width, sortTooltipDescending],
  );

  function clientXToSvgX(clientX: number): number | null {
    if (!svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return null;
    return ((clientX - rect.left) / rect.width) * width;
  }

  function handleMouseMove(e: MouseEvent<SVGSVGElement>) {
    if (!interactive || dragState) return;
    const svgX = clientXToSvgX(e.clientX);
    if (svgX !== null) setHoverSvgX(svgX);
  }

  function handleMouseLeave() {
    if (!dragState) setHoverSvgX(null);
  }

  function handleHandlePointerDown(
    e: PointerEvent<SVGGElement>,
    id: string,
    which: "start" | "end",
  ) {
    if (!onChangeSegmentRange) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setHoverSvgX(null);
    setDragState({ id, which, pointerId: e.pointerId });
  }

  function handleHandlePointerMove(
    e: PointerEvent<SVGGElement>,
    seg: LineDraggableSegmentInput,
    which: "start" | "end",
  ) {
    if (!dragState || !onChangeSegmentRange) return;
    if (dragState.id !== seg.id || dragState.which !== which || dragState.pointerId !== e.pointerId) {
      return;
    }
    e.stopPropagation();
    const svgX = clientXToSvgX(e.clientX);
    if (svgX === null) return;
    const targetX = invertLinearScale(svgX, geo.xDomainResolved, [geo.plot.x, geo.plot.x + geo.plot.width]);
    const [nextStart, nextEnd] = snapDragRange(seg.validXs, seg.startX, seg.endX, which, targetX);
    if (nextStart !== seg.startX || nextEnd !== seg.endX) {
      onChangeSegmentRange(seg.id, nextStart, nextEnd);
    }
  }

  function handleHandlePointerUp(e: PointerEvent<SVGGElement>) {
    if (dragState && dragState.pointerId === e.pointerId) {
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDragState(null);
    }
  }

  function handleHandleKeyDown(
    e: KeyboardEvent<SVGGElement>,
    seg: LineDraggableSegmentInput,
    which: "start" | "end",
  ) {
    if (!onChangeSegmentRange) return;
    const sorted = [...new Set(seg.validXs)].sort((a, b) => a - b);
    if (sorted.length < 2) return;
    const current = which === "start" ? seg.startX : seg.endX;
    const idx = sorted.indexOf(current);
    if (idx === -1) return;

    let nextVal: number | null = null;
    if (e.key === "ArrowLeft") {
      if (idx > 0) nextVal = sorted[idx - 1]!;
    } else if (e.key === "ArrowRight") {
      if (idx < sorted.length - 1) nextVal = sorted[idx + 1]!;
    } else if (e.key === "Home") {
      nextVal = which === "start" ? sorted[0]! : sorted[sorted.indexOf(seg.startX) + 1] ?? null;
    } else if (e.key === "End") {
      nextVal = which === "end" ? sorted[sorted.length - 1]! : sorted[sorted.indexOf(seg.endX) - 1] ?? null;
    } else {
      return;
    }

    if (nextVal === null) return;
    e.preventDefault();
    const [nextStart, nextEnd] = snapDragRange(seg.validXs, seg.startX, seg.endX, which, nextVal);
    if (nextStart !== seg.startX || nextEnd !== seg.endX) {
      onChangeSegmentRange(seg.id, nextStart, nextEnd);
    }
  }

  const xLabelFormatter = formatHoverX ?? formatX;
  const driverRows = hover ? hover.rows.filter((r) => !r.isReference) : [];
  const refRows = hover ? hover.rows.filter((r) => r.isReference) : [];
  const visibleRows = driverRows.slice(0, maxTooltipRows);
  const hiddenCount = Math.max(0, driverRows.length - visibleRows.length);
  const legendSeries = series.filter((s) => !s.hideFromLegend);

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
                strokeWidth={s.strokeWidth ?? (s.isReference ? 1.5 : 2)}
                strokeDasharray={s.isReference ? "6 4" : s.dashed ? "5 3" : undefined}
                strokeOpacity={s.strokeOpacity ?? (s.isReference ? 0.85 : 1)}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={s.polylinePoints}
              >
                <title>{s.label}</title>
              </polyline>
              {showDots && !s.isReference && !s.hideFromHover
                ? s.circles.map((c, idx) => (
                    <circle key={idx} cx={c.cx} cy={c.cy} r={2.5} fill={s.color}>
                      <title>{c.title ?? `${s.label}: (${formatX(c.x)}, ${formatY(c.y)})`}</title>
                    </circle>
                  ))
                : null}
            </g>
          ))}

          {mappedSegments.map((seg) => {
            const isDraggingSeg = dragState?.id === seg.id;
            const validSorted = [...new Set(seg.validXs)].sort((a, b) => a - b);
            const minX = validSorted[0] ?? seg.startX;
            const maxX = validSorted[validSorted.length - 1] ?? seg.endX;
            return (
              <g key={`seg-${seg.id}`}>
                <line
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  stroke={seg.color}
                  strokeWidth={isDraggingSeg ? 3 : 2.4}
                  strokeDasharray={seg.dashed ? "5 3" : undefined}
                  strokeLinecap="round"
                >
                  <title>{seg.liveReadout ?? seg.label}</title>
                </line>
                {onChangeSegmentRange ? (
                  <>
                    <g
                      role="slider"
                      tabIndex={0}
                      aria-label={`${seg.label} regression start lap`}
                      aria-valuemin={minX}
                      aria-valuemax={Math.max(minX, seg.endX - 1)}
                      aria-valuenow={seg.startX}
                      className="cursor-ew-resize"
                      style={{ touchAction: "none" }}
                      onPointerDown={(e) => handleHandlePointerDown(e, seg.id, "start")}
                      onPointerMove={(e) => handleHandlePointerMove(e, seg, "start")}
                      onPointerUp={handleHandlePointerUp}
                      onPointerCancel={handleHandlePointerUp}
                      onKeyDown={(e) => handleHandleKeyDown(e, seg, "start")}
                    >
                      <circle cx={seg.x1} cy={seg.y1} r={9} fill="transparent" />
                      <circle
                        cx={seg.x1}
                        cy={seg.y1}
                        r={isDraggingSeg && dragState?.which === "start" ? 5.5 : 4.5}
                        fill={seg.color}
                        stroke={
                          seg.isEdited || (isDraggingSeg && dragState?.which === "start")
                            ? "var(--color-accent-hover)"
                            : "var(--color-s0)"
                        }
                        strokeWidth={
                          seg.isEdited || (isDraggingSeg && dragState?.which === "start") ? 2.2 : 1.5
                        }
                      >
                        <title>{`Drag start (${seg.label}: ${formatX(seg.startX)})`}</title>
                      </circle>
                    </g>
                    <g
                      role="slider"
                      tabIndex={0}
                      aria-label={`${seg.label} regression end lap`}
                      aria-valuemin={Math.min(maxX, seg.startX + 1)}
                      aria-valuemax={maxX}
                      aria-valuenow={seg.endX}
                      className="cursor-ew-resize"
                      style={{ touchAction: "none" }}
                      onPointerDown={(e) => handleHandlePointerDown(e, seg.id, "end")}
                      onPointerMove={(e) => handleHandlePointerMove(e, seg, "end")}
                      onPointerUp={handleHandlePointerUp}
                      onPointerCancel={handleHandlePointerUp}
                      onKeyDown={(e) => handleHandleKeyDown(e, seg, "end")}
                    >
                      <circle cx={seg.x2} cy={seg.y2} r={9} fill="transparent" />
                      <circle
                        cx={seg.x2}
                        cy={seg.y2}
                        r={isDraggingSeg && dragState?.which === "end" ? 5.5 : 4.5}
                        fill={seg.color}
                        stroke={
                          seg.isEdited || (isDraggingSeg && dragState?.which === "end")
                            ? "var(--color-accent-hover)"
                            : "var(--color-s0)"
                        }
                        strokeWidth={
                          seg.isEdited || (isDraggingSeg && dragState?.which === "end") ? 2.2 : 1.5
                        }
                      >
                        <title>{`Drag end (${seg.label}: ${formatX(seg.endX)})`}</title>
                      </circle>
                    </g>
                  </>
                ) : null}
              </g>
            );
          })}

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

        {activeDragSegment?.liveReadout ? (
          <div className="pointer-events-none absolute top-2 left-1/2 z-20 -translate-x-1/2 rounded-control border border-accent bg-s0/95 px-3 py-1.5 text-[13px] font-medium tabular-nums text-text">
            {activeDragSegment.liveReadout}
          </div>
        ) : null}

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

      {legendSeries.length > 0 ? (
        <div className="flex flex-wrap gap-3 text-[13px] text-text-2">
          {legendSeries.map((s) => (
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
