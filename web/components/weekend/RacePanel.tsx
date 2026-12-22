import { useEffect, useMemo, useState } from "react";
import { teamColorByName } from "../../theme/teams";
import type { AsyncState } from "../../useWeekend";
import {
  assignTeammateDash,
  buildNeutralizationBands,
  buildRaceFuelTrendSeries,
  compoundColorVar,
  compoundShort,
  computeFuelAnchorLapSec,
  formatDeltaSec,
  formatLapSec,
  formatRaceDuration,
  formatRaceGap,
  getRaceSessions,
  neutralizationColorVar,
  pickDefaultRaceDrivers,
  type RaceDriverPreset,
  type RaceResponse,
  type WeekendRoundSummary,
} from "../../viewModel/weekend";
import { BarH } from "../charts/BarH";
import { LineChart } from "../charts/LineChart";
import { StintBar } from "../charts/StintBar";
import { WeatherStrip } from "./WeatherStrip";

interface RacePanelProps {
  round: WeekendRoundSummary | null;
  selectedSessionKey: number | null;
  onSelectSession: (sessionKey: number) => void;
  onCompareStrategy: () => void;
  state: AsyncState<RaceResponse>;
}

const PRESETS: readonly { id: RaceDriverPreset; label: string }[] = [
  { id: "podium", label: "Podium" },
  { id: "top5", label: "Top 5" },
  { id: "top10", label: "Top 10" },
  { id: "all", label: "All" },
];

export function RacePanel({
  round,
  selectedSessionKey,
  onSelectSession,
  onCompareStrategy,
  state,
}: RacePanelProps) {
  const raceSessions = getRaceSessions(round);
  const data = state.data;

  const [selectedDrivers, setSelectedDrivers] = useState<number[]>([]);
  const [cleanLapsOnly, setCleanLapsOnly] = useState(true);
  const [showFuelLine, setShowFuelLine] = useState(true);
  const [showAllStints, setShowAllStints] = useState(false);

  // Reset driver selection to Top 5 whenever a new session loads.
  useEffect(() => {
    if (!data) {
      setSelectedDrivers([]);
      return;
    }
    setSelectedDrivers(pickDefaultRaceDrivers(data.drivers, "top5"));
  }, [data?.session.sessionKey]);

  const activeDrivers = useMemo(() => {
    if (!data) return [];
    const wanted = new Set(selectedDrivers);
    return data.drivers.filter((d) => wanted.has(d.driverNumber));
  }, [data, selectedDrivers]);

  const dashedSet = useMemo(() => assignTeammateDash(activeDrivers), [activeDrivers]);

  const neutralizationBands = useMemo(
    () => (data ? buildNeutralizationBands(data.neutralizations) : []),
    [data],
  );

  const maxPosition = useMemo(() => {
    if (!data) return 20;
    let m = data.drivers.length;
    for (const d of data.drivers) {
      if (d.gridPosition && d.gridPosition > m) m = d.gridPosition;
      if (d.position && d.position > m) m = d.position;
    }
    return Math.max(2, m);
  }, [data]);

  const positionSeries = useMemo(() => {
    if (!data) return [];
    return activeDrivers
      .map((d) => ({
        id: `pos-${d.driverNumber}`,
        label: d.driverAbbr,
        color: teamColorByName(d.teamName),
        dashed: dashedSet.has(d.driverNumber),
        points: d.laps
          .filter((l) => l.position !== null)
          .map((l) => {
            const comp = compoundShort(l.compound);
            const parts: string[] = [];
            if (comp !== "?") parts.push(comp);
            if (l.lap > 0 && l.isPitIn) parts.push("Pit");
            return {
              x: l.lap,
              y: l.position!,
              detail: parts.length > 0 ? parts.join(" · ") : undefined,
            };
          }),
      }))
      .filter((s) => s.points.length > 0);
  }, [activeDrivers, dashedSet, data]);

  const lapTimeSeries = useMemo(() => {
    if (!data) return [];
    const driverLines = activeDrivers
      .map((d) => ({
        id: `lap-${d.driverNumber}`,
        label: d.driverAbbr,
        color: teamColorByName(d.teamName),
        dashed: dashedSet.has(d.driverNumber),
        points: d.laps
          .filter((l) =>
            l.lap >= 1 &&
            l.lapDurationSec !== null &&
            (cleanLapsOnly ? l.isCleanRacingLap : true),
          )
          .map((l) => {
            const comp = compoundShort(l.compound);
            const parts: string[] = [];
            if (comp !== "?") parts.push(comp);
            if (l.isPitIn) parts.push("Pit in");
            else if (l.isPitOut) parts.push("Pit out");
            return {
              x: l.lap,
              y: l.lapDurationSec!,
              detail: parts.length > 0 ? parts.join(" · ") : undefined,
            };
          }),
      }))
      .filter((s) => s.points.length > 0);

    if (showFuelLine && driverLines.length > 0) {
      const anchorSec = computeFuelAnchorLapSec(activeDrivers, data.fuelProfile.fuelPerLapSec);
      const fuelLine = buildRaceFuelTrendSeries(data.fuelProfile, anchorSec);
      if (fuelLine) {
        return [...driverLines, fuelLine];
      }
    }
    return driverLines;
  }, [activeDrivers, cleanLapsOnly, showFuelLine, dashedSet, data]);

  const gapSeries = useMemo(() => {
    if (!data) return [];
    return activeDrivers
      .map((d) => ({
        id: `gap-${d.driverNumber}`,
        label: d.driverAbbr,
        color: teamColorByName(d.teamName),
        dashed: dashedSet.has(d.driverNumber),
        points: d.laps
          .filter((l) => l.lap >= 1 && l.gapToLeaderSec !== null)
          .map((l) => {
            let detail: string | undefined;
            if (l.gapToLeaderSec! < 0.005) {
              detail = "Leader";
            } else if (l.intervalToAheadSec !== null && l.intervalToAheadSec > 0.005) {
              detail = `int +${l.intervalToAheadSec.toFixed(2)}s`;
            }
            return {
              x: l.lap,
              y: l.gapToLeaderSec!,
              detail,
            };
          }),
      }))
      .filter((s) => s.points.length > 0);
  }, [activeDrivers, dashedSet, data]);

  const fastestLapBars = useMemo(() => {
    if (!data) return [];
    return data.drivers
      .filter((d) => d.fastestLap !== null)
      .sort((a, b) => a.fastestLap!.lapDurationSec - b.fastestLap!.lapDurationSec)
      .slice(0, 10)
      .map((d) => {
        const fl = d.fastestLap!;
        return {
          id: `fl-${d.driverNumber}`,
          label: `${d.driverAbbr} (L${fl.lapNumber})`,
          value: Math.max(0.02, fl.gapToSessionFastestSec),
          displayValue:
            d.isSessionFastestLap || fl.gapToSessionFastestSec === 0
              ? formatLapSec(fl.lapDurationSec)
              : formatDeltaSec(fl.gapToSessionFastestSec),
          color: d.isSessionFastestLap ? "var(--color-purple)" : teamColorByName(d.teamName),
          stripColor: teamColorByName(d.teamName),
        };
      });
  }, [data]);

  const neutCounts = useMemo(() => {
    const counts = { SC: 0, VSC: 0, RED: 0 };
    if (!data) return counts;
    for (const s of data.neutralizations) {
      counts[s.type]++;
    }
    return counts;
  }, [data]);

  const winner = data?.drivers.find((d) => d.status === "FIN" && d.position === 1) ?? data?.drivers[0] ?? null;
  const visibleStintDrivers = useMemo(() => {
    if (!data) return [];
    return showAllStints ? data.drivers : data.drivers.slice(0, 10);
  }, [data, showAllStints]);

  function toggleDriver(driverNumber: number) {
    setSelectedDrivers((prev) =>
      prev.includes(driverNumber) ? prev.filter((n) => n !== driverNumber) : [...prev, driverNumber],
    );
  }

  function applyPreset(preset: RaceDriverPreset) {
    if (!data) return;
    setSelectedDrivers(pickDefaultRaceDrivers(data.drivers, preset));
  }

  const isRaceSession = data?.session.sessionType === "Race";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {raceSessions.map((s) => (
            <button
              key={s.sessionKey}
              type="button"
              onClick={() => onSelectSession(s.sessionKey)}
              className={`type-label h-8 rounded-control border px-3 ${
                s.sessionKey === selectedSessionKey
                  ? "border-accent bg-s2 text-text"
                  : "border-line text-text-2 hover:border-accent-hover"
              }`}
            >
              {s.sessionType}
            </button>
          ))}
        </div>

        {data ? (
          <div className="flex flex-wrap items-center gap-2">
            {data.isPreliminary ? (
              <span className="rounded bg-s2 px-2 py-1 text-[13px] font-medium text-yellow">
                Preliminary (session not final)
              </span>
            ) : null}

            {data.gridSource === "starting_grid" ? (
              <span className="rounded-control border border-line bg-s2 px-2 py-1 text-[13px] font-medium text-text-2">
                Grid: OpenF1
              </span>
            ) : data.gridSource === "qualifying_order" ? (
              <span className="rounded-control border border-yellow bg-s2 px-2 py-1 text-[13px] font-medium text-yellow">
                ⚠ Grid: qualifying (may differ from the real grid)
              </span>
            ) : (
              <span className="rounded-control border border-line bg-s2 px-2 py-1 text-[13px] font-medium text-text-3">
                Grid: unavailable
              </span>
            )}

            {isRaceSession ? (
              <button
                type="button"
                onClick={onCompareStrategy}
                className="type-label h-8 rounded-control border border-accent px-3 text-accent-text hover:border-accent-hover hover:bg-s2"
              >
                Compare with pre-race estimate →
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {raceSessions.length === 0 ? (
        <div className="rounded-control border border-line bg-s2 p-4 text-sm text-text-2">
          <p className="font-medium text-text">No Race or Sprint data available for this round yet.</p>
          <p className="mt-1 text-text-2">
            OpenF1 free tier restricts access while a Race or Sprint session is live (no F1TV login is used).
            Run <code className="rounded bg-s1 px-1.5 py-0.5 text-text">bun run refresh</code> after the session finishes to load post-race data.
          </p>
        </div>
      ) : state.status === "loading" ? (
        <p className="p-4 text-sm text-text-3">Loading post-race analysis…</p>
      ) : state.status === "error" ? (
        <p className="rounded-control bg-s2 p-4 text-sm text-red">
          Failed to load race analysis: {state.error}
        </p>
      ) : data ? (
        <>
          <WeatherStrip weather={data.weather} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Winner</p>
              <p className="mt-1 text-2xl font-bold text-text">
                {winner ? winner.driverAbbr : "—"}
              </p>
              <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                {winner
                  ? `${winner.teamName} · ${formatRaceDuration(winner.durationSec)} (${data.totalLaps}L)`
                  : "No classification"}
              </p>
            </div>

            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Fastest lap</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-purple">
                {data.sessionFastestLap ? formatLapSec(data.sessionFastestLap.lapDurationSec) : "—"}
              </p>
              <p className="mt-0.5 text-[13px] text-text-3">
                {data.sessionFastestLap
                  ? `${data.sessionFastestLap.driverAbbr} · L${data.sessionFastestLap.lapNumber} · ${data.sessionFastestLap.compound}`
                  : "No valid laps"}
              </p>
            </div>

            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Actual pit loss</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                {data.strategySummary.actualPitLoss.estimatedPitLossSec !== null
                  ? `${data.strategySummary.actualPitLoss.estimatedPitLossSec.toFixed(2)}s`
                  : "—"}
              </p>
              <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                {data.strategySummary.fastestPitStop
                  ? `Fastest stop: ${data.strategySummary.fastestPitStop.driverAbbr} ${data.strategySummary.fastestPitStop.stopDurationSec.toFixed(2)}s (L${data.strategySummary.fastestPitStop.lapNumber})`
                  : `${data.strategySummary.actualPitLoss.method}`}
              </p>
            </div>

            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Neutralizations</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                {data.neutralizations.length === 0 ? "Green race" : `${data.neutralizations.length} period${data.neutralizations.length === 1 ? "" : "s"}`}
              </p>
              <p className="mt-0.5 text-[13px] text-text-3">
                {data.neutralizations.length === 0
                  ? "No SC, VSC, or red flag recorded"
                  : `SC ${neutCounts.SC} · VSC ${neutCounts.VSC} · Red ${neutCounts.RED}`}
              </p>
            </div>
          </div>

          <section className="rounded-control bg-s2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="type-label text-text-3">Chart drivers</span>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className="h-7 rounded-control border border-line bg-s1 px-2.5 text-[13px] font-medium text-text-2 hover:border-accent-hover hover:text-text"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span className="ml-auto text-[13px] text-text-3">
                Dashed line = second car from same team
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {data.drivers.map((d) => {
                const isActive = selectedDrivers.includes(d.driverNumber);
                const isDashed = dashedSet.has(d.driverNumber);
                return (
                  <button
                    key={d.driverNumber}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => toggleDriver(d.driverNumber)}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-control border px-2 text-[13px] font-medium ${
                      isActive
                        ? "border-accent bg-s1 text-text"
                        : "border-transparent bg-s0/50 text-text-3 hover:border-line hover:text-text-2"
                    }`}
                    title={`${d.fullName} · ${d.teamName}`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3.5 w-[3px] shrink-0 rounded-full"
                      style={{ backgroundColor: teamColorByName(d.teamName) }}
                    />
                    <span>{d.driverAbbr}</span>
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
              <h3 className="type-title text-text">Lap time progression</h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex gap-1.5" role="group" aria-label="Lap time filter">
                  <button
                    type="button"
                    aria-pressed={cleanLapsOnly}
                    onClick={() => setCleanLapsOnly(true)}
                    className={`h-7 rounded-control border px-2.5 text-[13px] font-medium ${
                      cleanLapsOnly
                        ? "border-accent bg-s1 text-text"
                        : "border-line text-text-2 hover:border-accent-hover"
                    }`}
                  >
                    Clean laps
                  </button>
                  <button
                    type="button"
                    aria-pressed={!cleanLapsOnly}
                    onClick={() => setCleanLapsOnly(false)}
                    className={`h-7 rounded-control border px-2.5 text-[13px] font-medium ${
                      !cleanLapsOnly
                        ? "border-accent bg-s1 text-text"
                        : "border-line text-text-2 hover:border-accent-hover"
                    }`}
                  >
                    All laps
                  </button>
                </div>
                <button
                  type="button"
                  aria-pressed={showFuelLine}
                  onClick={() => setShowFuelLine((prev) => !prev)}
                  className={`h-7 rounded-control border px-2.5 text-[13px] font-medium ${
                    showFuelLine
                      ? "border-accent bg-s1 text-accent-text"
                      : "border-line text-text-2 hover:border-accent-hover"
                  }`}
                >
                  Est. fuel line
                </button>
              </div>
            </div>
            {lapTimeSeries.length === 0 ? (
              <p className="text-sm text-text-3">No matching lap times for selected drivers.</p>
            ) : (
              <LineChart
                title="Lap time progression by lap"
                series={lapTimeSeries}
                bands={neutralizationBands}
                width={840}
                height={280}
                xDomain={[1, Math.max(1, data.totalLaps)]}
                formatX={(v) => `L${Math.round(v)}`}
                formatHoverX={(v) => `Lap ${Math.round(v)}`}
                formatY={(v) => formatLapSec(v)}
                showDots={false}
              />
            )}
            <p className="mt-2 text-[13px] text-text-3">
              {cleanLapsOnly
                ? "Showing green-flag racing laps only (pit, Lap 1, neutralized, and >125% median outliers hidden)."
                : "Showing all valid laps including pit laps, Safety Car, and red-flag delays."}
            </p>
            <p className="mt-1 text-[13px] tabular-nums text-text-3">
              Fuel &amp; car-weight line is a <strong className="text-text-2">model estimate</strong> (2026 reg:{" "}
              {data.fuelProfile.dryCarMassKg} kg dry + ~{data.fuelProfile.startFuelKg} kg start fuel → ~
              {data.fuelProfile.startMassKg} kg to {data.fuelProfile.endMassKg} kg, −
              {data.fuelProfile.burnKgPerLap} kg/lap, −{data.fuelProfile.fuelPerLapSec.toFixed(3)} s/lap, −
              {data.fuelProfile.totalTimeGainSec.toFixed(2)}s total). Actual team fuel loads are not broadcast.
            </p>
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="rounded-control bg-s2 p-4">
              <h3 className="type-title mb-2 text-text">Position progression</h3>
              {positionSeries.length === 0 ? (
                <p className="text-sm text-text-3">Select at least one driver to display positions.</p>
              ) : (
                <LineChart
                  title="Lap-by-lap race position chart"
                  series={positionSeries}
                  bands={neutralizationBands}
                  width={640}
                  height={240}
                  invertY={true}
                  xDomain={[data.gridSource !== "none" ? 0 : 1, Math.max(1, data.totalLaps)]}
                  yDomain={[1, maxPosition]}
                  yTickCount={6}
                  formatX={(v) => (Math.round(v) === 0 ? "Grid" : `L${Math.round(v)}`)}
                  formatHoverX={(v) => (Math.round(v) === 0 ? "Starting grid" : `Lap ${Math.round(v)}`)}
                  formatY={(v) => `P${Math.round(v)}`}
                  showDots={false}
                />
              )}
            </section>

            <section className="rounded-control bg-s2 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="type-title text-text">Gap to leader</h3>
                <span className="text-[13px] text-text-3">0.0s leader at top</span>
              </div>
              {gapSeries.length === 0 ? (
                <p className="text-sm text-text-3">Select at least one driver to display gaps.</p>
              ) : (
                <LineChart
                  title="Gap to race leader per lap"
                  series={gapSeries}
                  bands={neutralizationBands}
                  width={640}
                  height={240}
                  invertY={true}
                  xDomain={[1, Math.max(1, data.totalLaps)]}
                  formatX={(v) => `L${Math.round(v)}`}
                  formatHoverX={(v) => `Lap ${Math.round(v)}`}
                  formatY={(v) => (v < 0.05 ? "0.0s" : `+${v.toFixed(1)}s`)}
                  showDots={false}
                />
              )}
              <p className="mt-2 text-[13px] text-text-3">
                Reconstructed from lap-crossing timestamps. SC, VSC, and red-flag periods are shaded.
              </p>
            </section>
          </div>

          <section className="rounded-control bg-s2 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="type-title text-text">Actual race strategy & stints</h3>
                {data.strategySummary.stopCountDistribution.map((entry) => (
                  <span
                    key={entry.stops}
                    className="rounded bg-s1 px-2 py-0.5 text-[13px] tabular-nums text-text-2"
                  >
                    {entry.stops}-stop: {entry.count}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {data.drivers.length > 10 ? (
                  <button
                    type="button"
                    onClick={() => setShowAllStints((prev) => !prev)}
                    className="h-7 rounded-control border border-line bg-s1 px-2.5 text-[13px] font-medium text-text-2 hover:border-accent-hover hover:text-text"
                  >
                    {showAllStints ? "Show top 10" : `Show all (${data.drivers.length})`}
                  </button>
                ) : null}
                {isRaceSession ? (
                  <button
                    type="button"
                    onClick={onCompareStrategy}
                    className="h-7 rounded-control border border-accent px-2.5 text-[13px] font-medium text-accent-text hover:border-accent-hover hover:bg-s1"
                  >
                    Compare with pre-race estimate →
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {visibleStintDrivers.map((d) => (
                <div
                  key={d.driverNumber}
                  className="grid grid-cols-1 items-center gap-2 rounded-control border border-line/50 bg-s1 px-3 py-2 md:grid-cols-[112px_minmax(0,1fr)_minmax(180px,280px)]"
                >
                  <div className="flex items-center gap-2 text-sm">
                    <span className="w-6 text-right tabular-nums text-text-3">
                      {d.status === "FIN" && d.position !== null ? d.position : d.status}
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-4 w-[3px] shrink-0 rounded-full"
                      style={{ backgroundColor: teamColorByName(d.teamName) }}
                    />
                    <span className="font-semibold text-text">{d.driverAbbr}</span>
                  </div>

                  {d.stints.length > 0 ? (
                    <StintBar
                      stints={d.stints.map((st) => ({
                        compound: st.compound,
                        laps: st.laps,
                        color: compoundColorVar(st.compound),
                        detail: `${st.compound} · L${st.lapStart}–L${st.lapEnd} (${st.laps} laps, age ${st.tyreAgeAtStart})`,
                      }))}
                      pitWindows={[]}
                      totalLaps={Math.max(1, data.totalLaps)}
                      label={`${d.driverAbbr} actual stints`}
                    />
                  ) : (
                    <p className="text-[13px] text-text-3">No stint data recorded</p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 text-[13px] tabular-nums text-text-2 md:justify-end">
                    {d.pits.length === 0 ? (
                      <span className="text-text-3">No stops</span>
                    ) : (
                      d.pits.map((p) => {
                        const laneTxt = p.laneDurationSec !== null ? `${p.laneDurationSec.toFixed(1)}s lane` : "—";
                        const stopTxt = p.stopDurationSec !== null ? `${p.stopDurationSec.toFixed(1)}s` : "—";
                        return (
                          <span
                            key={`${d.driverNumber}-pit-${p.stopNumber}`}
                            className="inline-flex items-center gap-1 rounded bg-s2 px-1.5 py-0.5"
                            title={`Stop ${p.stopNumber}: ${p.compoundBefore} → ${p.compoundAfter ?? "?"} · ${laneTxt}`}
                          >
                            <span className="text-text">L{p.lapNumber}</span>
                            <span className="text-text-3">{stopTxt}</span>
                            {p.neutralization ? (
                              <span
                                className="font-semibold"
                                style={{ color: neutralizationColorVar(p.neutralization) }}
                              >
                                {p.neutralization}
                              </span>
                            ) : null}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>

            {data.strategySummary.commonCompoundSequences.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-text-3">
                <span>Common sequences:</span>
                {data.strategySummary.commonCompoundSequences.map((seq) => (
                  <span key={seq.sequence.join("-")} className="inline-flex items-center gap-1 rounded bg-s1 px-2 py-0.5 text-text-2">
                    <span>{seq.sequence.map(compoundShort).join(" → ")}</span>
                    <span className="tabular-nums text-text-3">({seq.count})</span>
                  </span>
                ))}
              </div>
            ) : null}
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="rounded-control bg-s2 p-4">
              <h3 className="type-title mb-3 text-text">Fastest laps (top 10)</h3>
              <BarH items={fastestLapBars} emptyText="No valid fastest laps recorded." />
            </section>

            <section className="rounded-control bg-s2 p-4">
              <h3 className="type-title mb-3 text-text">Pit & strategy notes</h3>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[13px] text-text-3">Pit-loss method</dt>
                  <dd className="font-medium text-text">{data.strategySummary.actualPitLoss.method}</dd>
                </div>
                <div>
                  <dt className="text-[13px] text-text-3">Median pit lane</dt>
                  <dd className="tabular-nums font-medium text-text">
                    {data.strategySummary.actualPitLoss.medianLaneDurationSec !== null
                      ? `${data.strategySummary.actualPitLoss.medianLaneDurationSec.toFixed(2)}s`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] text-text-3">Median stationary stop</dt>
                  <dd className="tabular-nums font-medium text-text">
                    {data.strategySummary.actualPitLoss.medianStopDurationSec !== null
                      ? `${data.strategySummary.actualPitLoss.medianStopDurationSec.toFixed(2)}s`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] text-text-3">Samples (green only)</dt>
                  <dd className="tabular-nums font-medium text-text">
                    {data.strategySummary.actualPitLoss.netLossSampleCount} net / {data.strategySummary.actualPitLoss.laneSampleCount} lane (
                    {data.strategySummary.actualPitLoss.usedGreenFlagOnly ? "yes" : "mixed"})
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-[13px] text-text-3">
                Values reflect this session only from OpenF1 free post-session data. Use{" "}
                <strong className="text-text-2">Compare with pre-race estimate</strong> to review FP-based predictions.
              </p>
            </section>
          </div>

          <section className="rounded-control bg-s2 p-4">
            <h3 className="type-title mb-3 text-text">Classification</h3>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-[13px] text-text-3">
                    <th scope="col" className="py-2 pr-2 font-medium">Pos</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Driver</th>
                    <th scope="col" className="py-2 pr-2 text-right font-medium">Grid</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Delta</th>
                    <th scope="col" className="py-2 pr-2 text-right font-medium">Laps</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Time / Gap</th>
                    <th scope="col" className="py-2 pr-2 text-right font-medium">Stops</th>
                    <th scope="col" className="py-2 text-right font-medium">Fastest lap</th>
                  </tr>
                </thead>
                <tbody>
                  {data.drivers.map((d) => {
                    const delta = d.gridDelta;
                    return (
                      <tr key={d.driverNumber} className="border-b border-line/40">
                        <td className="py-1.5 pr-2 tabular-nums text-text-2">
                          {d.status === "FIN" && d.position !== null ? d.position : d.status}
                        </td>
                        <td className="py-1.5 pr-3">
                          <span
                            className="inline-flex items-center gap-2 font-medium text-text"
                            title={`${d.fullName} · ${d.teamName}`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-4 w-[3px] shrink-0 rounded-full"
                              style={{ backgroundColor: teamColorByName(d.teamName) }}
                            />
                            {d.driverAbbr}
                          </span>
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                          {d.gridPosition !== null ? `P${d.gridPosition}` : "—"}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">
                          {delta === null ? (
                            <span className="text-text-3">—</span>
                          ) : delta > 0 ? (
                            <span className="text-green">▲ {delta}</span>
                          ) : delta < 0 ? (
                            <span className="text-red">▼ {Math.abs(delta)}</span>
                          ) : (
                            <span className="text-text-3">● 0</span>
                          )}
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                          {d.lapsCompleted}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                          {formatRaceGap(d, data.totalLaps)}
                        </td>
                        <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                          {d.pitCount}
                        </td>
                        <td
                          className={`py-1.5 text-right tabular-nums ${
                            d.isSessionFastestLap ? "font-semibold text-purple" : "text-text-2"
                          }`}
                        >
                          {d.fastestLap
                            ? `${formatLapSec(d.fastestLap.lapDurationSec)} (L${d.fastestLap.lapNumber})`
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
