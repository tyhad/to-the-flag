import {
  buildScatterGeometry,
  type ScatterPointInput,
  type TrendlineInput,
} from "../../viewModel/chart";

interface ScatterChartProps {
  title: string;
  points: readonly ScatterPointInput[];
  trendlines?: readonly TrendlineInput[];
  width?: number;
  height?: number;
  formatX?: (v: number) => string;
  formatY?: (v: number) => string;
  legend?: readonly { id: string; label: string; color: string }[];
}

export function ScatterChart({
  title,
  points,
  trendlines = [],
  width = 640,
  height = 240,
  formatX = (v) => v.toFixed(1),
  formatY = (v) => v.toFixed(3),
  legend = [],
}: ScatterChartProps) {
  const geo = buildScatterGeometry(points, trendlines, {
    width,
    height,
    padding: { top: 14, right: 16, bottom: 26, left: 56 },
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

        {geo.lines.map((l) => (
          <line
            key={l.id}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            stroke={l.color}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            strokeOpacity={0.85}
          />
        ))}

        {geo.dots.map((d) => (
          <circle
            key={d.id}
            cx={d.cx}
            cy={d.cy}
            r={4}
            fill={d.color}
            fillOpacity={0.85}
          >
            <title>{`${d.label}: (${formatX(d.x)}, ${formatY(d.y)})`}</title>
          </circle>
        ))}
      </svg>

      {legend.length > 0 ? (
        <div className="flex flex-wrap gap-3 text-xs text-text-2">
          {legend.map((item) => (
            <span key={item.id} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
