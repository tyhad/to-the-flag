import { useMemo, useState } from "react";
import type { DryCompound } from "../../../engine/weekendTypes";
import { teamColorByName } from "../../theme/teams";
import type { AsyncState } from "../../useWeekend";
import {
  compoundColorVar,
  formatDeltaSec,
  formatLapSec,
  formatSlopeSec,
  formatWeekendError,
  getPracticeSessions,
  type PracticeResponse,
  type WeekendRoundSummary,
} from "../../viewModel/weekend";
import { BarH } from "../charts/BarH";
import { LineChart } from "../charts/LineChart";
import { ScatterChart } from "../charts/ScatterChart";
import { WeatherStrip } from "./WeatherStrip";

interface PracticePanelProps {
  round: WeekendRoundSummary | null;
  selectedSessionKey: number | null;
  onSelectSession: (sessionKey: number) => void;
  state: AsyncState<PracticeResponse>;
}

const COMPOUNDS: readonly DryCompound[] = ["SOFT", "MEDIUM", "HARD"];

export function PracticePanel({
  round,
  selectedSessionKey,
  onSelectSession,
  state,
}: PracticePanelProps) {
  const practiceSessions = getPracticeSessions(round);
  const [selectedCompound, setSelectedCompound] = useState<DryCompound>("MEDIUM");

  const data = state.data;
  const activeCompound = useMemo<DryCompound>(() => {
    if (!data) return selectedCompound;
    const present = data.degradation.byCompound.map((c) => c.compound);
    if (present.includes(selectedCompound)) return selectedCompound;
    return present[0] ?? selectedCompound;
  }, [data, selectedCompound]);

  const teamBars = useMemo(() => {
    if (!data) return [];
    return data.longRuns.byTeamCompound
      .filter((r) => r.compound === activeCompound)
      .map((r) => ({
        id: r.teamName,
        label: r.teamName,
        value: Math.max(0.05, r.gapToFastestSec),
        displayValue: r.gapToFastestSec === 0 ? "Fastest" : formatDeltaSec(r.gapToFastestSec),
        color: teamColorByName(r.teamName),
        stripColor: teamColorByName(r.teamName),
      }));
  }, [data, activeCompound]);

  const stintLines = useMemo(() => {
    if (!data) return [];
    return data.longRuns.stints
      .filter((s) => s.compound === activeCompound)
      .sort((a, b) => b.lapCount - a.lapCount)
      .slice(0, 6)
      .map((s) => ({
        id: `${s.driverAbbr}-${s.stintNumber}`,
        label: `${s.driverAbbr} (${s.lapCount}L)`,
        color: teamColorByName(s.teamName),
        points: s.points.map((p) => ({ x: p.lapOffset + 1, y: p.correctedSec })),
      }));
  }, [data, activeCompound]);

  const scatterPoints = useMemo(() => {
    if (!data) return [];
    return data.degradation.stints.map((s) => ({
      id: `${s.driverAbbr}-${s.stintNumber}-${s.compound}`,
      label: `${s.driverAbbr} ${s.compound}`,
      color: compoundColorVar(s.compound),
      x: s.basePaceSec,
      y: s.correctedSlopeSecPerLap,
    }));
  }, [data]);

  const driverRows = useMemo(() => {
    if (!data) return [];
    return data.longRuns.byDriverCompound.filter((r) => r.compound === activeCompound);
  }, [data, activeCompound]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {practiceSessions.map((s) => (
            <button
              key={s.sessionKey}
              type="button"
              aria-pressed={s.sessionKey === selectedSessionKey}
              onClick={() => onSelectSession(s.sessionKey)}
              className={`type-label h-8 rounded-control border px-3 transition-colors duration-150 ${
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
          <span className="rounded bg-s2 px-2 py-1 text-xs text-accent-text">
            {data.longRuns.label}
          </span>
        ) : null}
      </div>

      {practiceSessions.length === 0 ? (
        <p className="rounded-control bg-s2 p-4 text-sm text-text-2">
          No practice sessions available for this round yet.
        </p>
      ) : state.status === "loading" ? (
        <p role="status" className="p-4 text-sm text-text-3">Loading practice analysis…</p>
      ) : state.status === "error" ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-s2 p-4 text-sm text-red">
          <span>Failed to load practice analysis: {formatWeekendError(state.error)}</span>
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
      ) : data ? (
        <>
          <WeatherStrip weather={data.weather} />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Clean laps</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                {data.cleanSummary.cleanLapCount}
                <span className="ml-1 text-sm font-normal text-text-3">
                  / {data.cleanSummary.totalLaps}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-text-3">
                Dropped: {data.cleanSummary.dropped.pitLap} pit, {data.cleanSummary.dropped.neutralized} SC/red,{" "}
                {data.cleanSummary.dropped.outlier} outlier
              </p>
            </div>
            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Long-run stints</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                {data.longRuns.stints.length}
              </p>
              <p className="mt-0.5 text-xs text-text-3">
                {data.degradation.byCompound.length} dry compound(s) · ≥7L preferred (≥5L fallback)
              </p>
            </div>
            <div className="rounded-control bg-s2 p-3">
              <p className="type-label text-text-3">Fuel correction</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-text">
                {formatSlopeSec(data.longRuns.fuelPerLapSec)}
              </p>
              <p className="mt-0.5 text-xs text-text-3">
                {data.longRuns.fuelParams.fuelEffectSecPerKg} s/kg · {data.longRuns.fuelParams.raceFuelKg} kg /{" "}
                {data.longRuns.fuelParams.raceLaps}L
              </p>
            </div>
          </div>

          {data.longRuns.stints.length === 0 ? (
            <div className="rounded-control border border-line bg-s2 p-4 text-sm text-text-2">
              No dry-compound stints with at least 5 clean laps were found in{" "}
              <strong className="text-text">{data.session.sessionType}</strong>. Try another practice
              session, or open <strong className="text-text">Strategy</strong> to view all practice
              sessions combined.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {data.degradation.byCompound.map((c) => {
                  const isActive = c.compound === activeCompound;
                  return (
                    <button
                      key={c.compound}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setSelectedCompound(c.compound)}
                      className={`rounded-control border p-3 text-left transition-colors duration-150 ${
                        isActive ? "border-accent bg-s2" : "border-line bg-s0/40 hover:border-accent-hover"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: compoundColorVar(c.compound) }}
                        />
                        <span className="type-label text-text">{c.compound}</span>
                        <span className="ml-auto text-xs text-text-3">{c.stintCount} stints</span>
                      </div>
                      <p className="mt-2 text-lg font-bold tabular-nums text-text">
                        {formatSlopeSec(c.correctedSlopeSecPerLap)}
                      </p>
                      <p className="text-xs text-text-3">
                        Raw {formatSlopeSec(c.rawSlopeSecPerLap)} · Base {formatLapSec(c.basePaceSec)}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <section className="rounded-control bg-s2 p-4">
                  <h3 className="type-title mb-3 text-text">
                    Team long-run pace ({activeCompound})
                  </h3>
                  <BarH items={teamBars} emptyText="No team pace data for this compound." />
                </section>

                <section className="rounded-control bg-s2 p-4">
                  <h3 className="type-title mb-3 text-text">
                    Fuel-corrected stint curves ({activeCompound})
                  </h3>
                  <LineChart
                    title={`Fuel-corrected stint lap curves for ${activeCompound}`}
                    series={stintLines}
                    formatX={(v) => `L${Math.round(v)}`}
                    formatY={(v) => formatLapSec(v)}
                  />
                </section>
              </div>

              <section className="rounded-control bg-s2 p-4">
                <h3 className="type-title mb-3 text-text">Degradation slope vs base pace</h3>
                <ScatterChart
                  title="Stint degradation slope versus base pace"
                  points={scatterPoints}
                  formatX={(v) => formatLapSec(v)}
                  formatY={(v) => formatSlopeSec(v).replace(" s/lap", "")}
                  legend={COMPOUNDS.map((c) => ({
                    id: c,
                    label: c,
                    color: compoundColorVar(c),
                  }))}
                />
              </section>

              <section className="rounded-control bg-s2 p-4">
                <h3 className="type-title mb-3 text-text">
                  Driver long-run summary ({activeCompound})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-text-3">
                        <th className="py-2 pr-3 font-medium">Driver</th>
                        <th className="py-2 pr-3 font-medium">Team</th>
                        <th className="py-2 pr-3 text-right font-medium">Laps</th>
                        <th className="py-2 pr-3 text-right font-medium">Raw mean</th>
                        <th className="py-2 pr-3 text-right font-medium">Fuel-corrected</th>
                        <th className="py-2 text-right font-medium">Gap</th>
                      </tr>
                    </thead>
                    <tbody>
                      {driverRows.map((row) => (
                        <tr key={`${row.compound}-${row.driverAbbr}`} className="border-b border-line/40">
                          <td className="py-1.5 pr-3">
                            <span className="inline-flex items-center gap-2 font-medium text-text">
                              <span
                                aria-hidden="true"
                                className="h-4 w-[3px] rounded-full"
                                style={{ backgroundColor: teamColorByName(row.teamName) }}
                              />
                              {row.driverAbbr}
                            </span>
                          </td>
                          <td className="py-1.5 pr-3 text-text-2">{row.teamName}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                            {row.lapCount}
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                            {formatLapSec(row.rawMeanSec)}
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums font-medium text-text">
                            {formatLapSec(row.correctedMeanSec)}
                          </td>
                          <td className="py-1.5 text-right tabular-nums text-text-2">
                            {row.gapToFastestSec === 0 ? "Fastest" : formatDeltaSec(row.gapToFastestSec)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
