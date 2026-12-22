import { useRef } from "react";
import { tabDirection, useViewReveal } from "../../motion";
import { useWeekend } from "../../useWeekend";
import { formatWeekendError, type WeekendTab } from "../../viewModel/weekend";
import { Tabs, panelId, tabId, type TabItem } from "../Tabs";
import { PracticePanel } from "./PracticePanel";
import { QualifyingPanel } from "./QualifyingPanel";
import { RacePanel } from "./RacePanel";
import { SeasonPanel } from "./SeasonPanel";
import { SessionPicker } from "./SessionPicker";
import { StrategyPanel } from "./StrategyPanel";

const WEEKEND_TABS: readonly TabItem<WeekendTab>[] = [
  { id: "practice", label: "Practice" },
  { id: "qualifying", label: "Qualifying" },
  { id: "strategy", label: "Strategy" },
  { id: "race", label: "Race" },
  { id: "season", label: "Season" },
];

export function WeekendShell({ showRounds = true }: { showRounds?: boolean }) {
  const weekend = useWeekend();
  const panelRef = useRef<HTMLDivElement>(null);
  const prevTabIndex = useRef<number>(0);
  const {
    index,
    practice,
    qualifying,
    strategy,
    race,
    gpRace,
    seasonH2h,
    seasonStandings,
    compareStrategyOpen,
    setCompareStrategyOpen,
    selection,
  } = weekend;
  const activeTabIndex = WEEKEND_TABS.findIndex((t) => t.id === selection.tab);
  const dir = tabDirection(prevTabIndex.current, activeTabIndex);
  useViewReveal(panelRef, selection.tab, dir);
  prevTabIndex.current = activeTabIndex;

  if (index.status === "loading") {
    return (
      <div role="status" className="flex h-full items-center justify-center rounded-panel bg-s1 p-8 text-sm text-text-3">
        Loading weekend sessions…
      </div>
    );
  }

  if (index.status === "error") {
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 rounded-panel bg-s1 p-8 text-center">
        <h2 className="type-title text-text">Could not load session index</h2>
        <p className="text-sm text-red">{formatWeekendError(index.error)}</p>
        {index.retry ? (
          <button
            type="button"
            onClick={index.retry}
            className="type-label h-8 rounded-control border border-line px-3 text-text-2 hover:border-accent-hover hover:text-text"
          >
            Try again
          </button>
        ) : null}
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

  const { activeSeason, selectedRound, tab, practiceSessionKey, raceSessionKey } = selection;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
      <div
        aria-hidden={!showRounds || undefined}
        inert={!showRounds || undefined}
        className={`flex min-h-0 shrink-0 flex-col overflow-hidden transition-[width,max-height,margin,opacity] duration-[240ms] ease-[var(--ease-out-expo)] lg:h-full lg:max-h-none ${
          showRounds
            ? "mb-3 max-h-56 opacity-100 lg:mb-0 lg:mr-3 lg:w-[320px]"
            : "pointer-events-none mb-0 max-h-0 opacity-0 lg:mr-0 lg:w-0"
        }`}
      >
        <div
          className={`flex h-full w-full shrink-0 flex-col transition-transform duration-[240ms] ease-[var(--ease-out-expo)] lg:w-[320px] ${
            showRounds ? "translate-x-0" : "lg:-translate-x-4"
          }`}
        >
          <SessionPicker
            seasons={index.data.seasons}
            selectedSeason={index.data.selectedSeason}
            rounds={index.data.rounds}
            selectedRound={selectedRound?.round ?? null}
            onSeasonChange={weekend.setSeason}
            onRoundChange={weekend.setRound}
          />
        </div>
      </div>

      <main id="weekend-main" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 rounded-panel bg-s1 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h2 className="type-heading text-text">
              {tab === "season"
                ? `Season ${activeSeason ?? ""} · Overview`
                : selectedRound
                  ? `R${selectedRound.round} · ${selectedRound.raceName}`
                  : "Weekend analysis"}
            </h2>
            {tab === "season" ? (
              <p className="text-[13px] text-text-3">
                {index.data.rounds.length} round{index.data.rounds.length === 1 ? "" : "s"} in session database
              </p>
            ) : selectedRound?.circuitName ? (
              <p className="text-[13px] text-text-3">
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

        <div
          ref={panelRef}
          role="tabpanel"
          id={panelId("weekend", tab)}
          aria-labelledby={tabId("weekend", tab)}
          className="flex min-h-0 flex-1 flex-col"
        >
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
            <StrategyPanel
              state={strategy}
              gpRaceState={gpRace}
              onOpenRaceTab={() => weekend.setTab("race")}
            />
          ) : tab === "race" ? (
            <RacePanel
              round={selectedRound}
              selectedSessionKey={raceSessionKey}
              onSelectSession={weekend.setRaceSessionKey}
              strategyState={strategy}
              showStrategyCompare={compareStrategyOpen}
              onToggleStrategyCompare={(open) =>
                setCompareStrategyOpen((prev) => (open !== undefined ? open : !prev))
              }
              onOpenStrategyTab={() => weekend.setTab("strategy")}
              state={race}
            />
          ) : (
            <SeasonPanel
              season={activeSeason}
              h2hState={seasonH2h}
              standingsState={seasonStandings}
            />
          )}
        </div>
      </main>
    </div>
  );
}
