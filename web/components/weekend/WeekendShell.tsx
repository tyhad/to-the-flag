import { useWeekend } from "../../useWeekend";
import type { WeekendTab } from "../../viewModel/weekend";
import { Tabs, type TabItem } from "../Tabs";
import { PracticePanel } from "./PracticePanel";
import { QualifyingPanel } from "./QualifyingPanel";
import { RacePanel } from "./RacePanel";
import { SessionPicker } from "./SessionPicker";
import { StrategyPanel } from "./StrategyPanel";

const WEEKEND_TABS: readonly TabItem<WeekendTab>[] = [
  { id: "practice", label: "Practice" },
  { id: "qualifying", label: "Qualifying" },
  { id: "strategy", label: "Strategy" },
  { id: "race", label: "Race" },
];

export function WeekendShell() {
  const weekend = useWeekend();
  const { index, practice, qualifying, strategy, race, selection } = weekend;

  if (index.status === "loading") {
    return (
      <div className="flex h-full items-center justify-center rounded-panel bg-s1 p-8 text-sm text-text-3">
        Loading weekend sessions…
      </div>
    );
  }

  if (index.status === "error") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 rounded-panel bg-s1 p-8 text-center">
        <h2 className="type-title text-text">Could not load session index</h2>
        <p className="text-sm text-red">{index.error}</p>
      </div>
    );
  }

  if (!index.data || !index.data.available) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 rounded-panel bg-s1 p-8 text-center">
        <h2 className="type-title text-text">Weekend session data not found</h2>
        <p className="max-w-md text-sm text-text-2">
          {index.data?.message ??
            "Run `bun run refresh` (or `fetch_sessions.py`) to download OpenF1 session data into f1gstats-sessions.sqlite."}
        </p>
      </div>
    );
  }

  const { selectedRound, tab, practiceSessionKey, raceSessionKey } = selection;

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
      <SessionPicker
        seasons={index.data.seasons}
        selectedSeason={index.data.selectedSeason}
        rounds={index.data.rounds}
        selectedRound={selectedRound?.round ?? null}
        onSeasonChange={weekend.setSeason}
        onRoundChange={weekend.setRound}
      />

      <main className="flex min-h-0 min-w-0 flex-col gap-3 rounded-panel bg-s1 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h2 className="type-heading text-text">
              {selectedRound
                ? `R${selectedRound.round} · ${selectedRound.raceName}`
                : "Weekend analysis"}
            </h2>
            {selectedRound?.circuitName ? (
              <p className="text-xs text-text-3">
                {selectedRound.circuitName}
                {selectedRound.countryName ? ` · ${selectedRound.countryName}` : ""}
              </p>
            ) : null}
          </div>

          <Tabs
            label="Weekend analysis tabs"
            idPrefix="weekend"
            items={WEEKEND_TABS}
            selected={tab}
            onSelect={weekend.setTab}
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {tab === "practice" ? (
            <PracticePanel
              round={selectedRound}
              selectedSessionKey={practiceSessionKey}
              onSelectSession={weekend.setPracticeSessionKey}
              state={practice}
            />
          ) : tab === "qualifying" ? (
            <QualifyingPanel state={qualifying} />
          ) : tab === "strategy" ? (
            <StrategyPanel state={strategy} />
          ) : (
            <RacePanel
              round={selectedRound}
              selectedSessionKey={raceSessionKey}
              onSelectSession={weekend.setRaceSessionKey}
              onCompareStrategy={() => weekend.setTab("strategy")}
              state={race}
            />
          )}
        </div>
      </main>
    </div>
  );
}
