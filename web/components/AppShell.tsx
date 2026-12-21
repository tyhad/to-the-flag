import { useMemo, useState, type ReactNode } from "react";
import type { OddsResult } from "../../engine/odds";
import type { SeasonState } from "../../engine";
import type { TowerTab } from "../viewModel/tower";
import { useHealth } from "../useHealth";
import { useAccess } from "../useAccess";
import { useGrid } from "../useGrid";
import { useScenarioStore } from "../useScenarioStore";
import { useSeason } from "../useSeason";
import { useStrip } from "../useStrip";
import { useTitleInfo } from "../useTitleInfo";
import { useWorkspace } from "../useWorkspace";
import { useFreshness } from "../useFreshness";
import { useLiveMode } from "../useLiveMode";
import { loadMessage, type SeasonLoad } from "../viewModel/season";
import type { HealthState } from "../viewModel/health";
import { effectiveWorkspaceForLive, liveToggleLabel, liveToggleTone } from "../viewModel/liveMode";
import { dataNotice, type DataNotice } from "../viewModel/dataNotice";
import { DataNoticeBanner } from "./DataNoticeBanner";
import { NewDataNotice } from "./NewDataNotice";
import { AnalysisPlaceholder, AnalysisRail } from "./AnalysisRail";
import { Header, type AppModeControl, type LiveToggleControl } from "./Header";
import { resolveSide } from "../viewModel/compare";
import { seasonPhase, type SeasonPhase } from "../viewModel/seasonPhase";
import { resolveAppModeFromSearch, type AppMode } from "../viewModel/weekend";
import { ScenarioStrip, ScenarioStripPlaceholder } from "./ScenarioStrip";
import { SessionsPlaceholder, SessionsRail } from "./SessionsRail";
import { StandingsPanel, type CompareView } from "./StandingsPanel";
import { WeekendShell } from "./weekend/WeekendShell";

/** Three-region layout from DESIGN.md section 5: sessions rail 320px, standings, analysis rail 360px. */
function Frame({
  health,
  sessions,
  standings,
  analysis,
  strip,
  notice,
  newDataNotice,
  liveToggle,
  appMode,
  phase = "running",
}: {
  health: HealthState;
  phase?: SeasonPhase;
  sessions: ReactNode;
  standings: ReactNode;
  analysis: ReactNode;
  strip: ReactNode;
  notice: DataNotice | null;
  newDataNotice?: ReactNode;
  liveToggle?: LiveToggleControl;
  appMode?: AppModeControl;
}) {
  const [showSessions, setShowSessions] = useState(true);
  const [showAnalysis, setShowAnalysis] = useState(true);
  const hasNotice = Boolean(notice || newDataNotice);
  const gridCols =
    showSessions && showAnalysis
      ? "grid-cols-[320px_minmax(0,1fr)_360px]"
      : showSessions
        ? "grid-cols-[320px_minmax(0,1fr)]"
        : showAnalysis
          ? "grid-cols-[minmax(0,1fr)_360px]"
          : "grid-cols-[minmax(0,1fr)]";

  return (
    <>
      <a
        href="#standings"
        className="type-label absolute left-3 top-3 z-10 -translate-y-20 rounded-control bg-accent-fill px-3 py-2 text-text focus:translate-y-0"
      >
        Skip to standings
      </a>
      <div
        className={`grid h-full ${gridCols} gap-3 p-3 ${
          hasNotice ? "grid-rows-[auto_auto_minmax(0,1fr)_auto]" : "grid-rows-[auto_minmax(0,1fr)_auto]"
        }`}
      >
        <Header
          health={health}
          phase={phase}
          liveToggle={liveToggle}
          appMode={appMode}
          leftToggle={{ open: showSessions, onToggle: () => setShowSessions((v) => !v) }}
          rightToggle={{ open: showAnalysis, onToggle: () => setShowAnalysis((v) => !v) }}
        />
        {hasNotice ? (
          <div className="col-span-full flex flex-col gap-2">
            {notice ? <DataNoticeBanner notice={notice} /> : null}
            {newDataNotice}
          </div>
        ) : null}
        {showSessions ? sessions : null}
        {standings}
        {showAnalysis ? analysis : null}
        {strip}
      </div>
    </>
  );
}

/** Only mounted once the season is loaded, so the scenario always starts from real data. */
function Loaded({
  health,
  season,
  state,
  reloadSeason,
  appMode,
}: {
  health: HealthState;
  season: SeasonLoad;
  state: SeasonState;
  reloadSeason: () => Promise<boolean>;
  appMode: AppModeControl;
}) {
  const [workspace, dispatch] = useWorkspace(state);
  const store = useScenarioStore();
  const strip = useStrip(state, workspace, dispatch, store);
  const { compare } = strip;
  // One access state for the whole page: the strip's token dialog and the grid notice's buttons share it.
  const access = useAccess();
  // Which starting grid is in use. "Use OpenF1 grid" refreshes the season so the odds follow the change.
  const grid = useGrid(reloadSeason);
  // The "Title info" choice is shared by the table and the PNG card.
  const [titleInfo, setTitleInfo] = useTitleInfo();

  // Latest WDC odds result from the "Likely?" tab — null until the tab is opened and odds arrive.
  const [oddsResult, setOddsResult] = useState<OddsResult | null>(null);
  const [standingsTab, setStandingsTab] = useState<TowerTab>("wdc");
  const live = useLiveMode();
  const effectiveWorkspace = useMemo(
    () => effectiveWorkspaceForLive(workspace, live.enabled, live.feed),
    [workspace, live.enabled, live.feed],
  );
  const liveToggle: LiveToggleControl = {
    enabled: live.enabled,
    label: liveToggleLabel(live.enabled, live.feed, live.error),
    tone: liveToggleTone(live.enabled, live.feed, live.error),
    onToggle: live.toggle,
  };

  const isEditing = Object.keys(workspace.scenario.locks).length > 0;
  const freshness = useFreshness({
    baseline: {
      asOfRound: state.asOfRound,
      checkedAt: state.health.checkedAt,
    },
    isEditing,
  });

  const compareView = useMemo<CompareView | null>(() => {
    if (!compare.open) return null;
    const left = resolveSide(compare.left, effectiveWorkspace.scenario, store.scenarios);
    const right = resolveSide(compare.right, effectiveWorkspace.scenario, store.scenarios);
    if (!left || !right) return { ok: false, message: "Choose two scenarios that still fit the current data." };
    return { ok: true, left, right };
  }, [compare, effectiveWorkspace.scenario, store.scenarios]);

  return (
    <Frame
      health={health}
      phase={seasonPhase(state)}
      liveToggle={liveToggle}
      appMode={appMode}
      sessions={<SessionsRail state={state} workspace={workspace} dispatch={dispatch} />}
      standings={<StandingsPanel
          season={season}
          scenario={effectiveWorkspace.scenario}
          phase={seasonPhase(state)}
          compare={compareView}
          contenders={effectiveWorkspace.contenders}
          titleInfo={{ mode: titleInfo, onChange: setTitleInfo }}
          tab={standingsTab}
          onTabChange={setStandingsTab}
        />}
      analysis={
        <AnalysisRail
          state={state}
          workspace={effectiveWorkspace}
          dispatch={dispatch}
          onOddsResult={setOddsResult}
          grid={{ controls: grid, canWrite: access.canWrite, verdict: access.verdict }}
        />
      }
      strip={
        <ScenarioStrip
          state={state}
          workspace={workspace}
          store={store}
          strip={strip}
          access={access}
          oddsResult={oddsResult}
          titleInfoMode={titleInfo}
          standingsTab={standingsTab}
        />
      }
      notice={dataNotice(state.health, state.asOfRound)}
      newDataNotice={freshness.status === "new-data" ? <NewDataNotice message={freshness.message!} /> : null}
    />
  );
}

function initialAppMode(): AppMode {
  if (typeof window === "undefined") return "title";
  return resolveAppModeFromSearch(window.location.search);
}

export function AppShell() {
  const health = useHealth();
  const [season, reloadSeason] = useSeason();
  const [mode, setMode] = useState<AppMode>(initialAppMode);

  const handleModeChange = (next: AppMode) => {
    setMode(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "weekend") url.searchParams.set("mode", "weekend");
      else url.searchParams.delete("mode");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  };

  const appMode: AppModeControl = { mode, onChange: handleModeChange };

  if (mode === "weekend") {
    return (
      <div className="grid h-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-3 p-3">
        <Header
          health={health}
          phase={season.status === "ready" ? seasonPhase(season.state) : "running"}
          appMode={appMode}
        />
        <WeekendShell />
      </div>
    );
  }

  if (season.status === "ready") {
    return (
      <Loaded
        health={health}
        season={season}
        state={season.state}
        reloadSeason={reloadSeason}
        appMode={appMode}
      />
    );
  }

  return (
    <Frame
      health={health}
      appMode={appMode}
      sessions={
        <SessionsPlaceholder
          title={season.status === "loading" ? "Loading sessions" : "Sessions not loaded"}
          message={season.status === "error" ? loadMessage(season) : null}
        />
      }
      standings={<StandingsPanel season={season} />}
      analysis={<AnalysisPlaceholder />}
      strip={<ScenarioStripPlaceholder />}
      notice={null}
    />
  );
}