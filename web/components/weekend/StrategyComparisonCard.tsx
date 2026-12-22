import { useMemo } from "react";
import { teamColorByName } from "../../theme/teams";
import type { AsyncState } from "../../useWeekend";
import {
  buildStrategyComparison,
  compoundColorVar,
  compoundShort,
  formatDeltaSec,
  formatPitLossMethod,
  formatSlopeSec,
  type RaceResponse,
  type StrategyResponse,
} from "../../viewModel/weekend";
import { StintBar } from "../charts/StintBar";

interface StrategyComparisonCardProps {
  strategyState: AsyncState<StrategyResponse>;
  raceData: RaceResponse;
  context: "race" | "strategy";
  onClose?: () => void;
  onSwitchTab?: () => void;
}

export function StrategyComparisonCard({
  strategyState,
  raceData,
  context,
  onClose,
  onSwitchTab,
}: StrategyComparisonCardProps) {
  const comparison = useMemo(() => {
    if (!strategyState.data) return null;
    return buildStrategyComparison(strategyState.data, raceData);
  }, [strategyState.data, raceData]);

  return (
    <section
      aria-label="Pre-race estimate vs actual race comparison"
      className="rounded-control border border-accent bg-s2 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="type-title text-text">Pre-race estimate vs actual race</h3>
          <span className="rounded bg-s1 px-2 py-0.5 text-[13px] font-medium text-yellow">
            Estimate (indicative)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSwitchTab ? (
            <button
              type="button"
              onClick={onSwitchTab}
              className="h-7 rounded-control border border-line bg-s1 px-2.5 text-[13px] font-medium text-text-2 hover:border-accent-hover hover:text-text"
            >
              {context === "race" ? "Open full Strategy tab →" : "View full Race analysis →"}
            </button>
          ) : null}
          {context === "race" && onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="h-7 rounded-control border border-line bg-s1 px-2.5 text-[13px] font-medium text-text-2 hover:border-accent-hover hover:text-text"
            >
              Close
            </button>
          ) : null}
        </div>
      </div>

      {strategyState.status === "loading" || strategyState.status === "idle" ? (
        <p className="py-3 text-sm text-text-3">Loading pre-race strategy estimate…</p>
      ) : strategyState.status === "error" ? (
        <p className="rounded-control bg-s1 p-3 text-sm text-red">
          Could not load pre-race strategy estimate: {strategyState.error}
        </p>
      ) : comparison ? (
        <div className="flex flex-col gap-4">
          {comparison.contextNotes.length > 0 ? (
            <div className="rounded-control border border-yellow/50 bg-s1 px-3 py-2 text-[13px] text-text-2">
              {comparison.contextNotes.map((note, idx) => (
                <p key={idx} className={idx > 0 ? "mt-1" : ""}>
                  <span className="mr-1.5 font-semibold text-yellow">⚠</span>
                  {note}
                </p>
              ))}
            </div>
          ) : null}

          {!comparison.available ? (
            <p className="rounded-control bg-s1 p-3 text-sm text-text-2">
              Pre-race estimate unavailable: {comparison.reason ?? "Missing practice or pit-loss data."}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-control bg-s1 p-3">
                  <p className="type-label text-text-3">Pit loss</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-text">
                    {comparison.pitLoss.estimatedSec !== null
                      ? `${comparison.pitLoss.estimatedSec.toFixed(2)}s`
                      : "—"}
                    <span className="mx-1.5 font-normal text-text-3">→</span>
                    {comparison.pitLoss.actualSec !== null
                      ? `${comparison.pitLoss.actualSec.toFixed(2)}s`
                      : "—"}
                  </p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                    {comparison.pitLoss.deltaSec !== null
                      ? `Δ ${formatDeltaSec(comparison.pitLoss.deltaSec, 2)} · ${formatPitLossMethod(comparison.pitLoss.actualMethod)}`
                      : formatPitLossMethod(comparison.pitLoss.actualMethod)}
                  </p>
                </div>

                <div className="rounded-control bg-s1 p-3">
                  <p className="type-label text-text-3">Stop count</p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2">
                    <p className="text-lg font-bold tabular-nums text-text">
                      {comparison.stops.predicted !== null ? `${comparison.stops.predicted}-stop` : "—"}
                      <span className="mx-1.5 font-normal text-text-3">vs</span>
                      {comparison.stops.actualModal !== null ? `${comparison.stops.actualModal}-stop` : "—"}
                    </p>
                    <span
                      className={`text-[13px] font-semibold ${
                        comparison.stops.matched ? "text-green" : "text-orange"
                      }`}
                    >
                      {comparison.stops.matched ? "✓ Match" : "≠ Diff"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                    {comparison.stops.winnerAbbr !== null && comparison.stops.winnerStops !== null
                      ? `Winner ${comparison.stops.winnerAbbr}: ${comparison.stops.winnerStops}-stop`
                      : "No classified winner"}
                    {comparison.stops.distribution.length > 0
                      ? ` · Modal of ${comparison.stops.distribution.reduce((a, b) => a + b.count, 0)} FIN`
                      : ""}
                  </p>
                </div>

                <div className="rounded-control bg-s1 p-3">
                  <p className="type-label text-text-3">Compound sequence</p>
                  <p className="mt-1 text-base font-bold text-text">
                    {comparison.compounds.predictedSequence
                      ? comparison.compounds.predictedSequence.map(compoundShort).join(" → ")
                      : "—"}
                    <span className="mx-1.5 font-normal text-text-3">vs</span>
                    {comparison.compounds.mostCommonActual
                      ? comparison.compounds.mostCommonActual.sequence.map(compoundShort).join(" → ")
                      : "—"}
                  </p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                    {comparison.compounds.winnerSequence.length > 0
                      ? `Winner: ${comparison.compounds.winnerSequence.map(compoundShort).join(" → ")}`
                      : "—"}
                    {comparison.compounds.winnerMatchedCandidateRank !== null
                      ? ` (#${comparison.compounds.winnerMatchedCandidateRank} est.)`
                      : comparison.compounds.modalMatchedCandidateRank !== null
                        ? ` (modal #${comparison.compounds.modalMatchedCandidateRank} est.)`
                        : " (outside top 6)"}
                  </p>
                </div>

                <div className="rounded-control bg-s1 p-3">
                  <p className="type-label text-text-3">1st pit window</p>
                  <p className="mt-1 text-base font-bold tabular-nums text-text">
                    {comparison.firstPit.predictedWindow
                      ? `L${comparison.firstPit.predictedWindow.minLap}–L${comparison.firstPit.predictedWindow.maxLap}`
                      : "—"}
                    <span className="mx-1.5 font-normal text-text-3">vs</span>
                    {comparison.firstPit.actualMedianLap !== null
                      ? `L${comparison.firstPit.actualMedianLap.toFixed(1)}`
                      : "—"}
                  </p>
                  <p className="mt-0.5 text-[13px] tabular-nums text-text-3">
                    {comparison.firstPit.predictedWindow
                      ? `Opt L${comparison.firstPit.predictedWindow.optimalLap}`
                      : ""}
                    {comparison.firstPit.errorLaps !== null
                      ? ` · ${comparison.firstPit.errorLaps > 0 ? "+" : ""}${comparison.firstPit.errorLaps.toFixed(1)}L`
                      : ""}
                    {comparison.firstPit.top10PittersCount > 0
                      ? ` · ${comparison.firstPit.inWindowCount}/${comparison.firstPit.top10PittersCount} top 10 in window`
                      : ""}
                  </p>
                </div>
              </div>

              {comparison.driverRows.length > 0 ? (
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h4 className="type-label text-text-2">Top 5 actual stints vs predicted pit windows</h4>
                    <span className="text-[13px] text-text-3">
                      Shaded box = ±1.5s pre-race window · vertical line = optimal lap
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {comparison.driverRows.map((row) => (
                      <div
                        key={row.driverNumber}
                        className="grid grid-cols-1 items-center gap-2 rounded-control border border-line/60 bg-s1 px-3 py-2 md:grid-cols-[100px_minmax(0,1fr)_190px]"
                      >
                        <div className="flex items-center gap-2 text-sm">
                          <span className="w-5 text-right tabular-nums text-text-3">
                            {row.position ?? "—"}
                          </span>
                          <span
                            aria-hidden="true"
                            className="h-4 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: teamColorByName(row.teamName) }}
                          />
                          <span className="font-semibold text-text">{row.driverAbbr}</span>
                        </div>

                        {row.stints.length > 0 ? (
                          <StintBar
                            stints={row.stints.map((st) => ({
                              compound: st.compound,
                              laps: st.laps,
                              color: compoundColorVar(st.compound),
                              detail: `${st.compound} · L${st.lapStart}–L${st.lapEnd} (${st.laps} laps)`,
                            }))}
                            pitWindows={row.overlayWindows}
                            totalLaps={Math.max(1, raceData.totalLaps)}
                            label={`${row.driverAbbr} actual stints with pre-race pit window overlay`}
                          />
                        ) : (
                          <p className="text-[13px] text-text-3">No stint data recorded</p>
                        )}

                        <div className="text-[13px] tabular-nums text-text-3 md:text-right">
                          <span className="text-text-2">
                            {row.pitLaps.length > 0
                              ? `Pit ${row.pitLaps.map((l) => `L${l}`).join(", ")}`
                              : "No stops"}
                          </span>
                          {row.overlayLabel ? (
                            <span className="block">{row.overlayLabel}</span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="rounded-control bg-s1 p-3">
                <h4 className="type-label mb-2 text-text-2">
                  Compound degradation: pre-race FP input vs actual race
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-[13px] text-text-3">
                        <th scope="col" className="py-1.5 pr-3 font-medium">Compound</th>
                        <th scope="col" className="py-1.5 pr-3 text-right font-medium">FP pre-race (fuel-corr.)</th>
                        <th scope="col" className="py-1.5 pr-3 text-right font-medium">Race raw slope</th>
                        <th scope="col" className="py-1.5 pr-3 text-right font-medium">Race fuel-corr. (≥5L)</th>
                        <th scope="col" className="py-1.5 text-right font-medium">Delta (Race − FP)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.degradationRows.map((row) => (
                        <tr key={row.compound} className="border-b border-line/40 last:border-b-0">
                          <td className="py-1.5 pr-3">
                            <span className="inline-flex items-center gap-2 font-medium text-text">
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: compoundColorVar(row.compound) }}
                              />
                              <span>{row.compound}</span>
                              {row.preRaceSynthesized ? (
                                <span className="text-[13px] font-normal text-text-3">(synth.)</span>
                              ) : null}
                            </span>
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                            {formatSlopeSec(row.preRaceDegSecPerLap)}
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                            {row.actualRawSlopeSecPerLap !== null
                              ? `${formatSlopeSec(row.actualRawSlopeSecPerLap)} (n=${row.actualStintCount})`
                              : "—"}
                          </td>
                          <td className="py-1.5 pr-3 text-right tabular-nums font-medium text-text">
                            {formatSlopeSec(row.actualFuelCorrectedDegSecPerLap)}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">
                            {row.degDeltaSecPerLap === null ? (
                              <span className="text-text-3">—</span>
                            ) : (
                              <span
                                className={
                                  Math.abs(row.degDeltaSecPerLap) <= 0.03
                                    ? "text-green"
                                    : row.degDeltaSecPerLap > 0
                                      ? "text-red"
                                      : "text-accent-text"
                                }
                              >
                                {formatDeltaSec(row.degDeltaSecPerLap, 3).replace("s", " s/lap")}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
