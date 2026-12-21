import { buildHorizontalBarGeometry, type HorizontalBarInput } from "../../viewModel/chart";

interface BarHProps {
  items: readonly HorizontalBarInput[];
  maxValue?: number;
  emptyText?: string;
}

export function BarH({ items, maxValue, emptyText = "No data." }: BarHProps) {
  if (items.length === 0) {
    return <p className="text-sm text-text-3">{emptyText}</p>;
  }
  const geo = buildHorizontalBarGeometry(items, { maxValue });

  return (
    <div className="flex flex-col gap-1.5">
      {geo.bars.map((bar) => (
        <div key={bar.id} className="grid grid-cols-[minmax(90px,140px)_minmax(0,1fr)_76px] items-center gap-2">
          <div className="flex items-center gap-2 truncate text-sm text-text">
            {bar.stripColor ? (
              <span
                aria-hidden="true"
                className="h-4 w-[3px] shrink-0 rounded-full"
                style={{ backgroundColor: bar.stripColor }}
              />
            ) : null}
            <span className="truncate">{bar.label}</span>
          </div>
          <div className="h-3 overflow-hidden rounded bg-s2">
            <div
              className="h-full rounded"
              style={{
                width: `${bar.widthPct}%`,
                backgroundColor: bar.color,
              }}
            />
          </div>
          <span className="text-right text-xs tabular-nums text-text-2">{bar.displayValue}</span>
        </div>
      ))}
    </div>
  );
}
