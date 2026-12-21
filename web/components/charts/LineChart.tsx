import {
  buildLineSeriesGeometry,
  type ChartBandInput,
  type LineSeriesInput,
} from "../../viewModel/chart";

interface LineChartProps {
  title: string;
  series: readonly LineSeriesInput[];
  bands?: readonly ChartBandInput[];
  width?: number;
  height?: number;
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  invertY?: boolean;
  xDomain?: [number, number];
  yDomain?: [number, number];
  xTickCount?: number;
  yTickCount?: number;
  showDots?: boolean;
}

export function LineChart({
  title,
  series,
  bands = [],
  width = 640,
  height = 240,
  formatX = (v) => String(Math.round(v)),
  formatY = (v) => v.toFixed(2),
  invertY = false,
  xDomain,
  yDomain,
  xTickCount,
  yTickCount,
  showDots = true,
}: LineChartProps) {
  const topPadding = bands.length > 0 ? 22 : 14;
  const geo = buildLineSeriesGeometry(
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
    },
    bands,
  );

  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label={title}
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

        {geo.series.map((s) => (
          <g key={s.id}>
            <polyline
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "5 3" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.polylinePoints}
            >
              <title>{s.label}</title>
            </polyline>
            {showDots
              ? s.circles.map((c, idx) => (
                  <circle key={idx} cx={c.cx} cy={c.cy} r={2.5} fill={s.color}>
                    <title>{c.title ?? `${s.label}: (${formatX(c.x)}, ${formatY(c.y)})`}</title>
                  </circle>
                ))
              : null}
          </g>
        ))}
      </svg>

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
