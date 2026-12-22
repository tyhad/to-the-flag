import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { OddsResult } from "../../engine/odds";
import type { SeasonState } from "../../engine";
import { useViewReveal } from "../motion";
import type { TowerTab } from "../viewModel/tower";
import { canUndo, initialWorkspace, workspaceReducer } from "../viewModel/workspace";
import { resolveBrowserStorage } from "../viewModel/guards";
import { readTitleInfo, writeTitleInfo, type TitleInfoMode } from "../viewModel/titleInfo";
import { useAccess } from "../useAccess";
import { useGrid } from "../useGrid";
import { useScenarioStore } from "../useScenarioStore";
import { useSeason } from "../useSeason";
import { useStrip } from "../useStrip";
import { useFreshness } from "../useFreshness";
import { useLiveMode } from "../useLiveMode";
import { loadMessage, type SeasonLoad } from "../viewModel/season";
import { parseHealthResponse, type HealthState } from "../viewModel/health";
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

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <Header
          health={health}
          phase={phase}
          liveToggle={liveToggle}
          appMode={appMode}
          leftToggle={{ open: showSessions, onToggle: () => setShowSessions((v) => !v), label: "Sessions" }}
          rightToggle={{ open: showAnalysis, onToggle: () => setShowAnalysis((v) => !v), label: "Analysis" }}
        />
        {hasNotice ? (
          <div className="flex shrink-0 flex-col gap-2">
            {notice ? <DataNoticeBanner notice={notice} /> : null}
            {newDataNotice}
          </div>
        ) : null}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div
            aria-hidden={!showSessions || undefined}
            inert={!showSessions || undefined}
            className={`flex min-h-0 shrink-0 overflow-hidden transition-[width,margin-right,opacity] duration-[240ms] ease-[var(--ease-out-expo)] ${
              showSessions ? "mr-3 w-[320px] opacity-100" : "pointer-events-none mr-0 w-0 opacity-0"
            }`}
          >
            <div
              className={`flex h-full w-[320px] shrink-0 flex-col transition-transform duration-[240ms] ease-[var(--ease-out-expo)] ${
                showSessions ? "translate-x-0" : "-translate-x-4"
              }`}
            >
              {sessions}
            </div>
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">{standings}</div>

          <div
            aria-hidden={!showAnalysis || undefined}
            inert={!showAnalysis || undefined}
            className={`flex min-h-0 shrink-0 overflow-hidden transition-[width,margin-left,opacity] duration-[240ms] ease-[var(--ease-out-expo)] ${
              showAnalysis ? "ml-3 w-[360px] opacity-100" : "pointer-events-none ml-0 w-0 opacity-0"
            }`}
          >
            <div
              className={`flex h-full w-[360px] shrink-0 flex-col transition-transform duration-[240ms] ease-[var(--ease-out-expo)] ${
                showAnalysis ? "translate-x-0" : "translate-x-4"
              }`}
            >
              {analysis}
            </div>
          </div>
        </div>
        {strip}
    </div>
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
  const [workspace, dispatch] = useReducer(
    (current: ReturnType<typeof initialWorkspace>, message: Parameters<typeof workspaceReducer>[2]) =>
      workspaceReducer(state, current, message),
    state,
    initialWorkspace,
  );
  const store = useScenarioStore();
  const strip = useStrip(state, workspace, dispatch, store);
  const { compare } = strip;
  // One access state for the whole page: the strip's token dialog and the grid notice's buttons share it.
  const access = useAccess();
  // Which starting grid is in use. "Use OpenF1 grid" refreshes the season so the odds follow the change.
  const grid = useGrid(reloadSeason);
  // The "Title info" choice is shared by the table and the PNG card.
  const [titleInfo, setTitleInfoState] = useState<TitleInfoMode>(() =>
    readTitleInfo(resolveBrowserStorage("local")),
  );
  const setTitleInfo = useCallback((next: TitleInfoMode) => {
    setTitleInfoState(next);
    writeTitleInfo(next, resolveBrowserStorage("local"));
  }, []);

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
  const undoAvailable = canUndo(workspace);
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!undoAvailable) return;
      e.preventDefault();
      dispatch({ type: "undo" });
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [undoAvailable, dispatch]);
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
          standingsTab={standingsTab}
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
          dispatch={dispatch}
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
  const [health, setHealth] = useState<HealthState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/health", { signal: controller.signal });
        const body: unknown = await res.json().catch(() => null);
        setHealth(parseHealthResponse(res.ok, body));
      } catch {
        if (!controller.signal.aborted) setHealth({ status: "error", message: null });
      }
    })();
    return () => controller.abort();
  }, []);
  const [season, reloadSeason] = useSeason();
  const [mode, setMode] = useState<AppMode>(initialAppMode);
  const [everWeekend, setEverWeekend] = useState(mode === "weekend");
  const [showRounds, setShowRounds] = useState(true);
  const workspaceRef = useRef<HTMLDivElement>(null);
  useViewReveal(workspaceRef, mode, mode === "weekend" ? 1 : -1);

  const handleModeChange = (next: AppMode) => {
    if (next === "weekend") setEverWeekend(true);
    setMode(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "weekend") url.searchParams.set("mode", "weekend");
      else url.searchParams.delete("mode");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  };

  const appMode: AppModeControl = { mode, onChange: handleModeChange };

  return (
    <div ref={workspaceRef} className="h-full">
      <a
        href={mode === "weekend" ? "#weekend-main" : "#standings"}
        className="type-label absolute left-3 top-3 z-20 -translate-y-20 rounded-control bg-accent-fill px-3 py-2 text-text focus:translate-y-0"
      >
        {mode === "weekend" ? "Skip to weekend analysis" : "Skip to standings"}
      </a>

      <div hidden={mode !== "title"} inert={mode !== "title" || undefined} className="h-full">
        {season.status === "ready" ? (
          <Loaded
            health={health}
            season={season}
            state={season.state}
            reloadSeason={reloadSeason}
            appMode={appMode}
          />
        ) : (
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
        )}
      </div>

      {everWeekend || mode === "weekend" ? (
        <div
          hidden={mode !== "weekend"}
          inert={mode !== "weekend" || undefined}
          className="flex h-full flex-col gap-3 p-3"
        >
          <Header
            health={health}
            phase={season.status === "ready" ? seasonPhase(season.state) : "running"}
            appMode={appMode}
            leftToggle={{ open: showRounds, onToggle: () => setShowRounds((v) => !v), label: "Rounds" }}
          />
          <WeekendShell showRounds={showRounds} />
        </div>
      ) : null}
    </div>
  );
}