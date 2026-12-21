import { buildLineSeriesGeometry, type LineSeriesInput } from "../../viewModel/chart";

interface LineChartProps {
  title: string;
  series: readonly LineSeriesInput[];
  width?: number;
  height?: number;
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  invertY?: boolean;
}

export function LineChart({
  title,
  series,
  width = 640,
  height = 240,
  formatX = (v) => String(Math.round(v)),
  formatY = (v) => v.toFixed(2),
  invertY = false,
}: LineChartProps) {
  const geo = buildLineSeriesGeometry(series, {
    width,
    height,
    padding: { top: 14, right: 16, bottom: 26, left: 56 },
    invertY,
  });

  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label={title}
      >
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
              strokeLinejoin="round"
              strokeLinecap="round"
              points={s.polylinePoints}
            />
            {s.circles.map((c, idx) => (
              <circle key={idx} cx={c.cx} cy={c.cy} r={2.5} fill={s.color}>
                <title>{`${s.label}: (${formatX(c.x)}, ${formatY(c.y)})`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>

      {series.length > 0 ? (
        <div className="flex flex-wrap gap-3 text-xs text-text-2">
          {series.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              <span>{s.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
