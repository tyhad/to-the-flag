import { useEffect, useMemo, useRef, useState } from "react";
import { computeDriverH2h } from "../../../engine/seasonH2h";
import { tabDirection, useViewReveal } from "../../motion";
import { teamColorByName } from "../../theme/teams";
import type { AsyncState } from "../../useWeekend";
import {
  assignTeammateDash,
  formatDeltaSec,
  formatQualiGap,
  formatWeekendError,
  pickDefaultH2hPair,
  pickDefaultStandingsIds,
  type SeasonH2hResponse,
  type SeasonStandingsResponse,
  type SeasonSubTab,
  type StandingsEntity,
  type StandingsMetric,
  type StandingsPreset,
} from "../../viewModel/weekend";
import { LineChart } from "../charts/LineChart";
import { Tabs, panelId, tabId, type TabItem } from "../Tabs";

interface SeasonPanelProps {
  season: number | null;
  h2hState: AsyncState<SeasonH2hResponse>;
  standingsState: AsyncState<SeasonStandingsResponse>;
}

const SUB_TABS: readonly TabItem<SeasonSubTab>[] = [
  { id: "h2h", label: "Head-to-Head" },
  { id: "standings", label: "Standings trend" },
];

const WDC_PRESETS: readonly { id: StandingsPreset; label: string }[] = [
  { id: "top5", label: "Top 5" },
  { id: "top10", label: "Top 10" },
  { id: "all", label: "All" },
];

const WCC_PRESETS: readonly { id: StandingsPreset; label: string }[] = [
  { id: "top5", label: "Top 5" },
  { id: "all", label: "All" },
];

function formatRaceCell(pos: number | null, status: string | null): string {
  if (!status) return "—";
  if (status !== "FIN") return status;
  return pos !== null ? `P${pos}` : "—";
}

function formatAvg(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return `P${val.toFixed(1)}`;
}

function formatSignedAvg(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  if (Math.abs(val) < 0.05) return "0.0";
  return `${val > 0 ? "+" : ""}${val.toFixed(1)}`;
}

export function SeasonPanel({ season, h2hState, standingsState }: SeasonPanelProps) {
  const [subTab, setSubTab] = useState<SeasonSubTab>("h2h");
  const panelRef = useRef<HTMLDivElement>(null);
  const prevIdx = useRef(0);
  const curIdx = SUB_TABS.findIndex((t) => t.id === subTab);
  useViewReveal(panelRef, subTab, tabDirection(prevIdx.current, curIdx));
  prevIdx.current = curIdx;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          label="Season overview views"
          idPrefix="weekend-season"
          items={SUB_TABS}
          selected={subTab}
          onSelect={setSubTab}
        />
        {season !== null ? (
          <span className="rounded bg-s2 px-2 py-1 text-[13px] tabular-nums text-text-3">
            Season {season} · OpenF1 session results
          </span>
        ) : null}
      </div>

      <div
        ref={panelRef}
        role="tabpanel"
        id={panelId("weekend-season", subTab)}
        aria-labelledby={tabId("weekend-season", subTab)}
      >
        {subTab === "h2h" ? (
          <H2hView state={h2hState} />
        ) : (
          <StandingsTrendView state={standingsState} />
        )}
      </div>
    </div>
  );
}

function H2hView({ state }: { state: AsyncState<SeasonH2hResponse> }) {
  const data = state.data;
  const [driverA, setDriverA] = useState<string>("");
  const [driverB, setDriverB] = useState<string>("");
  const [sameTeamOnly, setSameTeamOnly] = useState<boolean>(true);
  const [teamFilter, setTeamFilter] = useState<string | null>(null);

  useEffect(() => {
    if (!data) {
      setDriverA("");
      setDriverB("");
      setTeamFilter(null);
      return;
    }
    const def = pickDefaultH2hPair(data);
    if (def) {
      setDriverA(def[0]);
      setDriverB(def[1]);
      setSameTeamOnly(true);
      setTeamFilter(null);
    }
  }, [data?.season]);

  const comparison = useMemo(() => {
    if (!data || !driverA || !driverB || driverA === driverB) return null;
    return computeDriverH2h(data.dataset, driverA, driverB, {
      sameTeamOnly,
      ...(sameTeamOnly && teamFilter ? { teamFilter } : {}),
    });
  }, [data, driverA, driverB, sameTeamOnly, teamFilter]);

  const qualiGapSeries = useMemo(() => {
    if (!comparison) return [];
    const pts = comparison.rounds
      .filter((r) => r.qualiGapSec !== null)
      .map((r) => ({
        x: r.round,
        y: r.qualiGapSec!,
        detail: `${r.qualiPhase ?? "?"} · P${r.qualiPosA ?? "—"} vs P${r.qualiPosB ?? "—"}`,
      }));
    if (pts.length === 0) return [];
    return [
      {
        id: `qgap-${comparison.driverA.driverAbbr}-${comparison.driverB.driverAbbr}`,
        label: `${comparison.driverA.driverAbbr} − ${comparison.driverB.driverAbbr} (neg = ${comparison.driverA.driverAbbr} faster)`,
        color: teamColorByName(comparison.driverA.teamName),
        points: pts,
      },
    ];
  }, [comparison]);

  const roundNameMap = useMemo(() => {
    const m = new Map<number, string>();
    if (comparison) {
      for (const r of comparison.rounds) {
        m.set(r.round, r.raceName.replace(/\s+Grand Prix/i, " GP"));
      }
    }
    return m;
  }, [comparison]);

  if (state.status === "loading") {
    return <p role="status" className="p-4 text-sm text-text-3">Loading season head-to-head…</p>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-s2 p-4 text-sm text-red">
        <span>Failed to load season head-to-head: {formatWeekendError(state.error)}</span>
        {state.retry ? (
          <button
            type="button"
            onClick={state.retry}
            className="type-label h-8 rounded-control border border-line px-3 text-text-2 hover:border-accent-hover hover:text-text"
          >
            Try again
          </button>
        ) : null}
      </div>
    );
  }
  if (!data || data.drivers.length < 2) {
    return (
      <p className="rounded-control bg-s2 p-4 text-sm text-text-2">
        No competitive session results available for head-to-head comparison yet.
      </p>
    );
  }

  function handleSelectTeammatePair(a: string, b: string, teamName: string) {
    setDriverA(a);
    setDriverB(b);
    setSameTeamOnly(true);
    setTeamFilter(teamName);
  }

  function handleDriverChange(slot: "a" | "b", next: string) {
    const other = slot === "a" ? driverB : driverA;
    if (slot === "a") setDriverA(next);
    else setDriverB(next);
    setTeamFilter(null);
    if (next === other) return;
    const dNext = data?.drivers.find((d) => d.driverAbbr === next);
    const dOther = data?.drivers.find((d) => d.driverAbbr === other);
    if (dNext && dOther && dNext.teamName !== dOther.teamName) {
      setSameTeamOnly(false);
    }
  }

  function handleSwap() {
    setDriverA(driverB);
    setDriverB(driverA);
  }

  const fasterMedianLabel =
    comparison && comparison.qualifying.medianGapSec !== null
      ? Math.abs(comparison.qualifying.medianGapSec) < 0.0005
        ? "Even on median pace"
        : comparison.qualifying.medianGapSec < 0
          ? `${comparison.driverA.driverAbbr} faster by ${formatQualiGap(Math.abs(comparison.qualifying.medianGapSec), comparison.qualifying.medianGapPct !== null ? Math.abs(comparison.qualifying.medianGapPct) : null)}`
          : `${comparison.driverB.driverAbbr} faster by ${formatQualiGap(Math.abs(comparison.qualifying.medianGapSec), comparison.qualifying.medianGapPct !== null ? Math.abs(comparison.qualifying.medianGapPct) : null)}`
      : "No shared qualifying times";

  const colorA = comparison ? teamColorByName(comparison.driverA.teamName) : "var(--color-line)";
  const colorB = comparison ? teamColorByName(comparison.driverB.teamName) : "var(--color-line)";

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-control bg-s2 p-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 text-sm text-text-2">
            <span className="text-[13px] text-text-3">Driver A</span>
            <select
              aria-label="Driver A"
              value={driverA}
              onChange={(e) => handleDriverChange("a", e.target.value)}
              className="h-8 rounded-control border border-line bg-s1 px-2 text-sm text-text"
            >
              {data.drivers.map((d) => (
                <option key={d.driverAbbr} value={d.driverAbbr}>
                  {d.driverAbbr} — {d.fullName} ({d.teamName})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap Driver A and Driver B"
            className="h-8 rounded-control border border-line bg-s1 px-2.5 text-sm text-text-2 hover:border-accent-hover hover:text-text"
          >
            ⇄
          </button>

          <label className="flex items-center gap-2 text-sm text-text-2">
            <span className="text-[13px] text-text-3">Driver B</span>
            <select
              aria-label="Driver B"
              value={driverB}
              onChange={(e) => handleDriverChange("b", e.target.value)}
              className="h-8 rounded-control border border-line bg-s1 px-2 text-sm text-text"
            >
              {data.drivers.map((d) => (
                <option key={d.driverAbbr} value={d.driverAbbr}>
                  {d.driverAbbr} — {d.fullName} ({d.teamName})
                </option>
              ))}
            </select>
          </label>

          <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-[13px] text-text-2">
            <input
              type="checkbox"
              checked={sameTeamOnly}
              onChange={(e) => {
                setSameTeamOnly(e.target.checked);
                if (!e.target.checked) setTeamFilter(null);
              }}
              className="accent-accent"
            />
            <span>Same-team rounds only</span>
          </label>
        </div>

        {comparison ? (
          <p className="mt-2 text-[13px] text-text-3">
            Comparing {comparison.sharedRounds} shared round{comparison.sharedRounds === 1 ? "" : "s"}
            {teamFilter ? ` at ${teamFilter}` : ""}
            {!sameTeamOnly && comparison.sameTeamRounds > 0 && comparison.sameTeamRounds < comparison.sharedRounds
              ? ` (${comparison.sameTeamRounds} as teammates)`
              : ""}
            . Qualifying gap uses highest shared phase (Q3 → Q2 → Q1).
          </p>
        ) : driverA === driverB ? (
          <p className="mt-2 text-[13px] text-yellow">Select two different drivers to compare.</p>
        ) : null}
      </section>

      {comparison && comparison.sharedRounds > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Qualifying H2H</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                <span>{comparison.qualifying.winsA}</span>
                <span className="mx-1.5 text-text-3">–</span>
                <span>{comparison.qualifying.winsB}</span>
              </p>
              <p className="mt-0.5 text-[13px] tabular-nums text-text-2">{fasterMedianLabel}</p>
              <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                Mean{" "}
                {formatQualiGap(comparison.qualifying.meanGapSec, comparison.qualifying.meanGapPct)}
                {comparison.sprintQualifying.total > 0
                  ? ` · SQ ${comparison.sprintQualifying.winsA}–${comparison.sprintQualifying.winsB}`
                  : ""}
              </p>
            </div>

            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Race H2H</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                <span>{comparison.race.winsA}</span>
                <span className="mx-1.5 text-text-3">–</span>
                <span>{comparison.race.winsB}</span>
              </p>
              <p className="mt-0.5 text-[13px] text-text-2">
                {comparison.race.bothDnf > 0
                  ? `${comparison.race.bothDnf} double DNF/DSQ excluded`
                  : `${comparison.race.total} race duels decided`}
              </p>
              <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                {comparison.sprint.total > 0
                  ? `Sprint: ${comparison.sprint.winsA}–${comparison.sprint.winsB}${comparison.sprint.bothDnf > 0 ? ` (${comparison.sprint.bothDnf} both out)` : ""}`
                  : "No sprint duels"}
              </p>
            </div>

            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Season totals</p>
              <div className="mt-1 flex flex-col gap-1 text-sm tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-text">
                    <span aria-hidden="true" className="h-3.5 w-[3px] rounded-full" style={{ backgroundColor: colorA }} />
                    {comparison.driverA.driverAbbr}
                  </span>
                  <span className="text-text">
                    {comparison.driverA.points} pts · {comparison.driverA.wins}W · {comparison.driverA.podiums}P · {comparison.driverA.poles} Pole
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-text">
                    <span aria-hidden="true" className="h-3.5 w-[3px] rounded-full" style={{ backgroundColor: colorB }} />
                    {comparison.driverB.driverAbbr}
                  </span>
                  <span className="text-text">
                    {comparison.driverB.points} pts · {comparison.driverB.wins}W · {comparison.driverB.podiums}P · {comparison.driverB.poles} Pole
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Avg grid / finish / DNF</p>
              <div className="mt-1 flex flex-col gap-1 text-sm tabular-nums">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-text">{comparison.driverA.driverAbbr}</span>
                  <span className="text-text-2">
                    {formatAvg(comparison.driverA.avgGrid)} / {formatAvg(comparison.driverA.avgFinish)} ({formatSignedAvg(comparison.driverA.avgGridDelta)}) · {comparison.driverA.dnfs} DNF
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-text">{comparison.driverB.driverAbbr}</span>
                  <span className="text-text-2">
                    {formatAvg(comparison.driverB.avgGrid)} / {formatAvg(comparison.driverB.avgFinish)} ({formatSignedAvg(comparison.driverB.avgGridDelta)}) · {comparison.driverB.dnfs} DNF
                  </span>
                </div>
              </div>
            </div>
          </div>

          <section className="rounded-control bg-s2 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="type-title text-text">
                Qualifying gap per round ({comparison.driverA.driverAbbr} vs {comparison.driverB.driverAbbr})
              </h3>
              <span className="text-[13px] text-text-3">
                Negative = {comparison.driverA.driverAbbr} faster · positive = {comparison.driverB.driverAbbr} faster
              </span>
            </div>
            {qualiGapSeries.length === 0 ? (
              <p className="text-sm text-text-3">No shared qualifying times available.</p>
            ) : (
              <LineChart
                title={`Qualifying time gap between ${comparison.driverA.driverAbbr} and ${comparison.driverB.driverAbbr}`}
                series={qualiGapSeries}
                referenceLines={[{ id: "zero-gap", y: 0, label: "0.000s", color: "var(--color-text-2)" }]}
                width={840}
                height={240}
                formatX={(v) => `R${Math.round(v)}`}
                formatHoverX={(v) => {
                  const r = Math.round(v);
                  const name = roundNameMap.get(r);
                  return name ? `R${r} · ${name}` : `R${r}`;
                }}
                formatY={(v) => formatDeltaSec(v)}
                showDots={true}
              />
            )}
          </section>

          <section className="rounded-control bg-s2 p-4">
            <h3 className="type-title mb-3 text-text">Round-by-round breakdown</h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[13px] text-text-3">
                    <th scope="col" className="py-2 pr-2 font-medium">Rd</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Grand Prix</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Quali</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Q-Gap</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Grid</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Race</th>
                    <th scope="col" className="py-2 text-right font-medium">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rounds.map((r) => {
                    const gapTone =
                      r.qualiGapSec === null
                        ? "text-text-3"
                        : r.qualiGapSec < 0
                          ? "text-green"
                          : r.qualiGapSec > 0
                            ? "text-red"
                            : "text-text-2";
                    return (
                      <tr key={r.round} className="border-b border-line/40">
                        <td className="py-1.5 pr-2 tabular-nums text-text-3">R{r.round}</td>
                        <td className="py-1.5 pr-3 text-text">
                          {r.raceName.replace(/\s+Grand Prix/i, " GP")}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                          P{r.qualiPosA ?? "—"} / P{r.qualiPosB ?? "—"}
                        </td>
                        <td className={`py-1.5 pr-3 text-right tabular-nums ${gapTone}`}>
                          {r.qualiGapSec !== null
                            ? `${formatDeltaSec(r.qualiGapSec)} (${r.qualiPhase ?? "?"})`
                            : "—"}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                          P{r.gridA ?? "—"} / P{r.gridB ?? "—"}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-text">
                          {formatRaceCell(r.racePosA, r.raceStatusA)} /{" "}
                          {formatRaceCell(r.racePosB, r.raceStatusB)}
                        </td>
                        <td className="py-1.5 text-right tabular-nums text-text-2">
                          {r.pointsA} / {r.pointsB}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : comparison ? (
        <p className="rounded-control bg-s2 p-4 text-sm text-text-2">
          No matching rounds found for this filter. Turn off “Same-team rounds only” to compare across different teams.
        </p>
      ) : null}

      <section className="rounded-control bg-s2 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="type-title text-text">All teammate battles</h3>
          <span className="text-[13px] text-text-3">Select any pair to load it above</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[13px] text-text-3">
                <th scope="col" className="py-2 pr-3 font-medium">Team</th>
                <th scope="col" className="py-2 pr-3 font-medium">Pair</th>
                <th scope="col" className="py-2 pr-2 text-right font-medium">Rounds</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Quali</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Median Q-gap</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Race</th>
                <th scope="col" className="py-2 text-right font-medium">Points</th>
              </tr>
            </thead>
            <tbody>
              {data.teammatePairs.map((pair) => {
                const isSelected =
                  sameTeamOnly &&
                  teamFilter === pair.teamName &&
                  ((driverA === pair.driverA && driverB === pair.driverB) ||
                    (driverA === pair.driverB && driverB === pair.driverA));
                return (
                  <tr
                    key={`${pair.teamName}-${pair.driverA}-${pair.driverB}`}
                    className={`cursor-pointer border-b border-line/40 ${
                      isSelected ? "bg-s1" : "hover:bg-s1/60"
                    }`}
                    onClick={() => handleSelectTeammatePair(pair.driverA, pair.driverB, pair.teamName)}
                  >
                    <td className="py-1.5 pr-3">
                      <span className="inline-flex items-center gap-2 text-text">
                        <span
                          aria-hidden="true"
                          className="h-4 w-[3px] shrink-0 rounded-full"
                          style={{ backgroundColor: teamColorByName(pair.teamName) }}
                        />
                        <span>{pair.teamName}</span>
                        {!pair.isPrimaryForTeam ? (
                          <span className="rounded bg-s1 px-1.5 py-0.5 text-[13px] text-text-3">
                            sub
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 font-medium text-text">
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectTeammatePair(pair.driverA, pair.driverB, pair.teamName);
                        }}
                        className="type-label text-left text-text hover:text-accent-text"
                      >
                        {pair.driverA} vs {pair.driverB}
                      </button>
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-3">
                      {pair.sharedTeamRounds}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-text">
                      {pair.qualiWinsA}–{pair.qualiWinsB}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                      {formatQualiGap(pair.qualiMedianGapSec, pair.qualiMedianGapPct)}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-text">
                      {pair.raceWinsA}–{pair.raceWinsB}
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-text-2">
                      {pair.pointsA}–{pair.pointsB}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function StandingsTrendView({ state }: { state: AsyncState<SeasonStandingsResponse> }) {
  const data = state.data;
  const [entity, setEntity] = useState<StandingsEntity>("drivers");
  const [metric, setMetric] = useState<StandingsMetric>("points");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const allSeries = useMemo(() => {
    if (!data) return [];
    return entity === "drivers" ? data.drivers : data.constructors;
  }, [data, entity]);

  useEffect(() => {
    if (!data) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds(pickDefaultStandingsIds(allSeries, "top5"));
  }, [data?.season, entity]);

  const activeSeries = useMemo(() => {
    const wanted = new Set(selectedIds);
    return allSeries.filter((s) => wanted.has(s.id));
  }, [allSeries, selectedIds]);

  const dashedSet = useMemo(() => {
    if (entity === "constructors") return new Set<string>();
    const mapInput = activeSeries.map((s, idx) => ({ driverNumber: idx, teamName: s.teamName }));
    const dashedNums = assignTeammateDash(mapInput);
    const ids = new Set<string>();
    activeSeries.forEach((s, idx) => {
      if (dashedNums.has(idx)) ids.add(s.id);
    });
    return ids;
  }, [activeSeries, entity]);

  const roundNameMap = useMemo(() => {
    const m = new Map<number, string>();
    if (data) {
      for (const r of data.rounds) {
        m.set(r.round, r.raceName.replace(/\s+Grand Prix/i, " GP"));
      }
    }
    return m;
  }, [data]);

  const lineSeries = useMemo(() => {
    return activeSeries.map((s) => ({
      id: s.id,
      label: s.label,
      color: teamColorByName(s.teamName),
      dashed: dashedSet.has(s.id),
      points: s.points.map((p) => ({
        x: p.round,
        y:
          metric === "points"
            ? p.points
            : metric === "position"
              ? p.rank
              : p.gapToLeader,
        detail:
          metric === "points"
            ? p.roundPoints > 0
              ? `+${p.roundPoints}`
              : undefined
            : `${p.points} pts`,
      })),
    }));
  }, [activeSeries, dashedSet, metric]);

  if (state.status === "loading") {
    return <p role="status" className="p-4 text-sm text-text-3">Loading standings trend…</p>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-s2 p-4 text-sm text-red">
        <span>Failed to load standings trend: {formatWeekendError(state.error)}</span>
        {state.retry ? (
          <button
            type="button"
            onClick={state.retry}
            className="type-label h-8 rounded-control border border-line px-3 text-text-2 hover:border-accent-hover hover:text-text"
          >
            Try again
          </button>
        ) : null}
      </div>
    );
  }
  if (!data || data.rounds.length === 0) {
    return (
      <p className="rounded-control bg-s2 p-4 text-sm text-text-2">
        No race or sprint results recorded for this season yet.
      </p>
    );
  }

  const maxRound = data.rounds[data.rounds.length - 1]!.round;
  const minRound = data.rounds[0]!.round;
  const maxRank = Math.max(2, allSeries.length);
  const leaderPts = allSeries[0]?.currentPoints ?? 0;
  const presets = entity === "drivers" ? WDC_PRESETS : WCC_PRESETS;

  function toggleId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-control bg-s2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1.5" role="group" aria-label="Championship entity">
            <button
              type="button"
              aria-pressed={entity === "drivers"}
              onClick={() => setEntity("drivers")}
              className={`type-label h-8 rounded-control border px-3 ${
                entity === "drivers"
                  ? "border-accent bg-s1 text-text"
                  : "border-line text-text-2 hover:border-accent-hover"
              }`}
            >
              Drivers (WDC)
            </button>
            <button
              type="button"
              aria-pressed={entity === "constructors"}
              onClick={() => setEntity("constructors")}
              className={`type-label h-8 rounded-control border px-3 ${
                entity === "constructors"
                  ? "border-accent bg-s1 text-text"
                  : "border-line text-text-2 hover:border-accent-hover"
              }`}
            >
              Constructors (WCC)
            </button>
          </div>

          <div className="flex gap-1.5" role="group" aria-label="Trend metric">
            {(
              [
                { id: "points", label: "Points" },
                { id: "position", label: "Position" },
                { id: "gap", label: "Gap to leader" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={metric === m.id}
                onClick={() => setMetric(m.id)}
                className={`h-8 rounded-control border px-2.5 text-[13px] font-medium ${
                  metric === m.id
                    ? "border-accent bg-s1 text-text"
                    : "border-line text-text-2 hover:border-accent-hover"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedIds(pickDefaultStandingsIds(allSeries, p.id))}
                className="h-7 rounded-control border border-line bg-s1 px-2.5 text-[13px] font-medium text-text-2 hover:border-accent-hover hover:text-text"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {allSeries.map((s) => {
            const isActive = selectedIds.includes(s.id);
            const isDashed = dashedSet.has(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => toggleId(s.id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-control border px-2 text-[13px] font-medium ${
                  isActive
                    ? "border-accent bg-s1 text-text"
                    : "border-transparent bg-s0/50 text-text-3 hover:border-line hover:text-text-2"
                }`}
                title={`${s.fullName} · ${s.currentPoints} pts`}
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-[3px] shrink-0 rounded-full"
                  style={{ backgroundColor: teamColorByName(s.teamName) }}
                />
                <span>{s.label}</span>
                {isActive && isDashed ? (
                  <span className="text-[13px] text-text-3" aria-label="dashed line">
                    --
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-control bg-s2 p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="type-title text-text">
            {entity === "drivers" ? "WDC" : "WCC"}{" "}
            {metric === "points"
              ? "cumulative points"
              : metric === "position"
                ? "championship position"
                : "gap to leader"}
          </h3>
          {entity === "drivers" ? (
            <span className="text-[13px] text-text-3">
              Dashed line = second car from same team
            </span>
          ) : null}
        </div>
        {lineSeries.length === 0 ? (
          <p className="text-sm text-text-3">Select at least one entry to plot the trend.</p>
        ) : (
          <LineChart
            title={`${entity === "drivers" ? "Drivers" : "Constructors"} ${metric} progression`}
            series={lineSeries}
            width={840}
            height={300}
            invertY={metric === "position" || metric === "gap"}
            sortTooltipDescending={metric === "points"}
            xDomain={[minRound, Math.max(minRound + 1, maxRound)]}
            yDomain={metric === "position" ? [1, maxRank] : undefined}
            formatX={(v) => `R${Math.round(v)}`}
            formatHoverX={(v) => {
              const r = Math.round(v);
              const name = roundNameMap.get(r);
              return name ? `R${r} · ${name}` : `R${r}`;
            }}
            formatY={(v) =>
              metric === "points"
                ? `${Math.round(v)} pts`
                : metric === "position"
                  ? `P${Math.round(v)}`
                  : v < 0.5
                    ? "Leader"
                    : `-${Math.round(v)} pts`
            }
            showDots={data.rounds.length <= 12}
          />
        )}
      </section>

      <section className="rounded-control bg-s2 p-4">
        <h3 className="type-title mb-3 text-text">
          {entity === "drivers" ? "Drivers" : "Constructors"} table (after R{maxRound})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[13px] text-text-3">
                <th scope="col" className="py-2 pr-2 font-medium">Pos</th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {entity === "drivers" ? "Driver" : "Constructor"}
                </th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Points</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Gap</th>
                <th scope="col" className="py-2 pr-2 text-right font-medium">Wins</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Podiums</th>
                <th scope="col" className="py-2 text-right font-medium">Last 5 rounds</th>
              </tr>
            </thead>
            <tbody>
              {allSeries.map((s) => {
                const gap = Math.round((leaderPts - s.currentPoints) * 100) / 100;
                return (
                  <tr key={s.id} className="border-b border-line/40">
                    <td className="py-1.5 pr-2 tabular-nums text-text-3">{s.currentRank}</td>
                    <td className="py-1.5 pr-3">
                      <span
                        className="inline-flex items-center gap-2 font-medium text-text"
                        title={s.fullName}
                      >
                        <span
                          aria-hidden="true"
                          className="h-4 w-[3px] shrink-0 rounded-full"
                          style={{ backgroundColor: teamColorByName(s.teamName) }}
                        />
                        <span>{s.label}</span>
                        {entity === "drivers" ? (
                          <span className="text-[13px] font-normal text-text-3">{s.teamName}</span>
                        ) : null}
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums font-semibold text-text">
                      {s.currentPoints}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                      {gap === 0 ? "Leader" : `-${gap}`}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">{s.wins}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                      {s.podiums}
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-text-3">
                      {s.lastFive.join(" · ")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
