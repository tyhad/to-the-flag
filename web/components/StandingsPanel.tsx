import { useMemo, useRef, useState } from "react";
import type { Scenario } from "../../engine";
import { tabDirection, useViewReveal } from "../motion";
import { loadMessage, type SeasonLoad } from "../viewModel/season";
import { seasonPhase as phaseOf, standingsHint, standingsMessage, type SeasonPhase } from "../viewModel/seasonPhase";
import { buildCompareRows, type CompareSide } from "../viewModel/compare";
import { buildTowerRows, type TowerTab } from "../viewModel/tower";
import {
  DEFAULT_TITLE_INFO,
  TITLE_INFO_LABEL,
  TITLE_INFO_MODES,
  TITLE_INFO_OPTION_HINTS,
  TITLE_INFO_OPTION_LABELS,
  titleInfoVisible,
  type TitleInfoMode,
} from "../viewModel/titleInfo";
import { CompareTable } from "./CompareTable";
import { EmptyState } from "./EmptyState";
import { FinishLane } from "./FinishLane";
import { SegmentedRadio } from "./SegmentedRadio";
import { Tabs, panelId, tabId, type TabItem } from "./Tabs";
import { Tower } from "./Tower";

const TITLE_INFO_LABEL_ID = "title-info-label";
const TITLE_INFO_OPTIONS = TITLE_INFO_MODES.map((id) => ({
  id,
  label: TITLE_INFO_OPTION_LABELS[id],
  hint: TITLE_INFO_OPTION_HINTS[id],
}));

const TABS: readonly TabItem<TowerTab>[] = [
  { id: "wdc", label: "WDC" },
  { id: "wcc", label: "WCC" },
];

/** Compare mode: the two scenarios to show side by side, or why they cannot be shown. */
export type CompareView = { ok: true; left: CompareSide; right: CompareSide } | { ok: false; message: string };

interface StandingsPanelProps {
  season: SeasonLoad;
  /** The owner's locked results. Undefined means the table as it stands. */
  scenario?: Scenario;
  /** Where the season stands. Defaults to the state's own phase. */
  phase?: SeasonPhase;
  /** When set, the panel compares two scenarios instead of showing the projected table. */
  compare?: CompareView | null;
  /** The drivers drawn in the finish lane. */
  contenders?: readonly string[];
  /** The "Title info" choice and how to change it. Without it the table decides as Auto and has no switch. */
  titleInfo?: { mode: TitleInfoMode; onChange: (mode: TitleInfoMode) => void };
  /** Currently selected standings tab. When omitted, managed internally. */
  tab?: TowerTab;
  /** Callback when user changes the standings tab. */
  onTabChange?: (tab: TowerTab) => void;
}

export function StandingsPanel({
  season,
  scenario,
  phase: propPhase,
  compare,
  contenders,
  titleInfo,
  tab: propTab,
  onTabChange,
}: StandingsPanelProps) {
  const [internalTab, setInternalTab] = useState<TowerTab>("wdc");
  const tab = propTab ?? internalTab;
  const setTab = onTabChange ?? setInternalTab;
  const panelRef = useRef<HTMLDivElement>(null);
  const prevIdx = useRef(0);
  const curIdx = TABS.findIndex((t) => t.id === tab);
  useViewReveal(panelRef, tab, tabDirection(prevIdx.current, curIdx));
  prevIdx.current = curIdx;
  const state = season.status === "ready" ? season.state : undefined;
  const rows = useMemo(() => (state ? buildTowerRows(state, scenario, tab) : []), [state, scenario, tab]);
  const hasLocks = Object.keys(scenario?.locks ?? {}).length > 0;
  const phase = propPhase ?? (state ? phaseOf(state) : "running");
  const notStarted = standingsMessage(phase);
  const hint = standingsHint(phase, hasLocks);
  // The WDC and the WCC decide separately: Auto looks at the rows of the table being viewed.
  const showTitleInfo = titleInfoVisible(titleInfo?.mode ?? DEFAULT_TITLE_INFO, rows);
  const compareRows = useMemo(
    () => (state && compare?.ok ? buildCompareRows(state, compare.left.scenario, compare.right.scenario, tab) : []),
    [state, compare, tab],
  );

  return (
    <main
      id="standings"
      tabIndex={-1}
      aria-labelledby="standings-title"
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden rounded-panel bg-s1 p-4"
    >
      <div className="flex shrink-0 items-center justify-between gap-3">
        <h2 id="standings-title" className="type-title text-text">
          {compare ? "Compare scenarios" : phase === "complete" ? "Final standings" : "Projected standings"}
        </h2>
        <Tabs label="Standings type" idPrefix="standings" items={TABS} selected={tab} onSelect={setTab} />
      </div>
      <div
        ref={panelRef}
        role="tabpanel"
        id={panelId("standings", tab)}
        aria-labelledby={tabId("standings", tab)}
        // The panel scrolls, so a keyboard user must be able to focus it and use the arrow keys.
        tabIndex={0}
        className="min-h-0 flex-1 scroll-p-3 overflow-y-auto"
      >
        {season.status === "ready" && compare ? (
          compare.ok ? (
            <CompareTable rows={compareRows} leftLabel={compare.left.label} rightLabel={compare.right.label} tab={tab} />
          ) : (
            <EmptyState title="Pick two scenarios to compare">{compare.message}</EmptyState>
          )
        ) : season.status === "ready" && notStarted ? (
          <EmptyState title={notStarted.title}>{notStarted.text}</EmptyState>
        ) : season.status === "ready" ? (
          <div className="flex flex-col gap-3">
            {hint ? <p className="type-body text-text-2">{hint}</p> : null}
            {titleInfo ? (
              <div className="flex items-center gap-3">
                <span id={TITLE_INFO_LABEL_ID} className="type-label text-text-2">
                  {TITLE_INFO_LABEL}
                </span>
                <SegmentedRadio
                  options={TITLE_INFO_OPTIONS}
                  value={titleInfo.mode}
                  onChange={titleInfo.onChange}
                  ariaLabelledBy={TITLE_INFO_LABEL_ID}
                />
              </div>
            ) : null}
            <Tower
              rows={rows}
              label={tab === "wdc" ? "Drivers' championship" : "Constructors' championship"}
              showTitleInfo={showTitleInfo}
            />
          </div>
        ) : (
          <EmptyState
            title={season.status === "loading" ? "Loading standings" : "Standings not loaded"}
            action={
              season.status === "error" ? (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="type-label h-9 rounded-control bg-accent-fill px-4 text-text hover:bg-accent-fill-hover"
                >
                  Try again
                </button>
              ) : undefined
            }
          >
            {season.status === "error" ? loadMessage(season) : null}
          </EmptyState>
        )}
      </div>
      {state && !compare && tab === "wdc" && contenders ? <FinishLane state={state} scenario={scenario} contenders={contenders} /> : null}
    </main>
  );
}