import {
  buildStintBarGeometry,
  type StintBarSegmentInput,
  type StintBarWindowInput,
} from "../../viewModel/chart";
import { compoundShort } from "../../viewModel/weekend";

interface StintBarProps {
  stints: readonly StintBarSegmentInput[];
  pitWindows: readonly StintBarWindowInput[];
  totalLaps: number;
  label: string;
}

export function StintBar({ stints, pitWindows, totalLaps, label }: StintBarProps) {
  const width = 560;
  const height = 40;
  const barY = 10;
  const barH = 18;
  const geo = buildStintBarGeometry(stints, pitWindows, totalLaps, width);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto"
      role="img"
      aria-label={label}
    >
      {geo.segments.map((seg, i) => (
        <g key={`${seg.compound}-${i}`}>
          <rect
            x={seg.x + 1}
            y={barY}
            width={Math.max(1, seg.width - 2)}
            height={barH}
            rx={4}
            fill={seg.color}
            fillOpacity={0.85}
          >
            <title>{seg.detail ?? `${seg.compound} (${seg.laps} laps)`}</title>
          </rect>
          {seg.width >= 42 ? (
            <text
              x={seg.x + seg.width / 2}
              y={barY + barH / 2 + 4}
              textAnchor="middle"
              fill="var(--color-s0)"
              fontSize={11}
              fontWeight={700}
            >
              {`${compoundShort(seg.compound)} · ${seg.laps}L`}
            </text>
          ) : null}
        </g>
      ))}

      {geo.windows.map((pw) => (
        <g key={`pw-${pw.stopIndex}`}>
          <rect
            x={pw.x}
            y={barY - 4}
            width={pw.width}
            height={barH + 8}
            rx={3}
            fill="var(--color-text)"
            fillOpacity={0.14}
            stroke="var(--color-text)"
            strokeOpacity={0.45}
            strokeWidth={1}
          >
            <title>{`Stop ${pw.stopIndex} window: L${pw.minLap}–L${pw.maxLap} (opt L${pw.optimalLap})`}</title>
          </rect>
          <line
            x1={pw.optimalX}
            x2={pw.optimalX}
            y1={barY - 6}
            y2={barY + barH + 6}
            stroke="var(--color-text)"
            strokeWidth={2}
          />
        </g>
      ))}
    </svg>
  );
}
