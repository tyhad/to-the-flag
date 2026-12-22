import { useEffect, useRef } from "react";
import {
  sessionBadgeLabel,
  type WeekendRoundSummary,
} from "../../viewModel/weekend";

interface SessionPickerProps {
  seasons: readonly number[];
  selectedSeason: number | null;
  rounds: readonly WeekendRoundSummary[];
  selectedRound: number | null;
  onSeasonChange: (season: number) => void;
  onRoundChange: (round: number) => void;
}

export function SessionPicker({
  seasons,
  selectedSeason,
  rounds,
  selectedRound,
  onSeasonChange,
  onRoundChange,
}: SessionPickerProps) {
  const activeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeBtnRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [selectedRound, selectedSeason]);

  return (
    <aside className="flex h-full max-h-56 min-h-0 flex-col gap-3 rounded-panel bg-s1 p-4 lg:max-h-none">
      <div className="flex items-center justify-between gap-2">
        <h2 className="type-title text-text">Rounds</h2>
        {seasons.length > 0 ? (
          <select
            aria-label="Season"
            value={selectedSeason ?? seasons[0]}
            onChange={(e) => onSeasonChange(Number(e.target.value))}
            className="h-8 rounded-control border border-line bg-s2 px-2 text-sm tabular-nums text-text focus:border-accent-hover"
          >
            {seasons.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-1">
        {rounds.map((r) => {
          const active = r.round === selectedRound;
          return (
            <button
              key={`${r.season}-${r.round}`}
              ref={active ? activeBtnRef : null}
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => onRoundChange(r.round)}
              className={`flex flex-col gap-1 rounded-control border px-3 py-2 text-left transition-colors duration-150 ${
                active
                  ? "border-accent bg-s2 text-text"
                  : "border-transparent bg-s0/40 text-text-2 hover:border-line hover:bg-s2/60"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium text-text">
                  <span className="mr-1.5 tabular-nums text-text-3">R{String(r.round).padStart(2, "0")}</span>
                  {r.raceName.replace(/\s+Grand Prix/i, " GP")}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {r.sessions.map((s) => (
                  <span
                    key={s.sessionKey}
                    className="rounded bg-s1 px-1.5 py-0.5 text-[11px] font-medium text-text-3"
                  >
                    {sessionBadgeLabel(s.sessionType)}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
