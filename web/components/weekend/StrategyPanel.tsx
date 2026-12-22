import type { AsyncState } from "../../useWeekend";
import {
  compoundColorVar,
  compoundShort,
  formatDeltaSec,
  formatLapSec,
  formatPitLossLabel,
  formatPitLossMethod,
  formatSlopeSec,
  formatWeekendError,
  type RaceResponse,
  type StrategyResponse,
} from "../../viewModel/weekend";
import { StintBar } from "../charts/StintBar";
import { StrategyComparisonCard } from "./StrategyComparisonCard";

interface StrategyPanelProps {
  state: AsyncState<StrategyResponse>;
  gpRaceState?: AsyncState<RaceResponse>;
  onOpenRaceTab?: () => void;
}

export function StrategyPanel({ state, gpRaceState, onOpenRaceTab }: StrategyPanelProps) {
  if (state.status === "loading") {
    return <p role="status" className="p-4 text-sm text-text-3">Computing pre-race strategy estimate…</p>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-s2 p-4 text-sm text-red">
        <span>Failed to load strategy estimate: {formatWeekendError(state.error)}</span>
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
  const data = state.data;
  if (!data) {
    return (
      <p className="rounded-control bg-s2 p-4 text-sm text-text-2">
        Select a round to inspect the pre-race strategy estimate.
      </p>
    );
  }

  const { pitLoss, strategy } = data;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm text-text-2">
          <span>
            Practice used:{" "}
            <strong className="text-text">
              {data.practiceSessionsUsed.map((s) => s.sessionType).join(", ") || "none"}
            </strong>
          </span>
        </div>
        <span className="rounded bg-s2 px-2 py-1 text-xs font-medium text-yellow">
          {strategy.label}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">Circuit pit loss</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-text">
            {pitLoss?.estimatedPitLossSec != null
              ? `${pitLoss.estimatedPitLossSec.toFixed(2)}s`
              : "—"}
          </p>
          <p className="mt-0.5 text-xs text-accent-text">
            {pitLoss ? formatPitLossLabel(pitLoss.label) : "No circuit reference"}
          </p>
          {pitLoss ? (
            <p className="mt-0.5 text-[11px] text-text-3">
              {formatPitLossMethod(pitLoss.method)} · Lane {pitLoss.medianLaneDurationSec?.toFixed(2) ?? "—"}s · Stop{" "}
              {pitLoss.medianStopDurationSec?.toFixed(2) ?? "—"}s · {pitLoss.raceLaps}L
            </p>
          ) : null}
        </div>

        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">Best 1-stop</p>
          <p className="mt-1 text-xl font-bold text-text">
            {strategy.bestOneStop
              ? strategy.bestOneStop.compounds.map(compoundShort).join(" → ")
              : "—"}
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-text-3">
            {strategy.bestOneStop
              ? `Pit L${strategy.bestOneStop.optimalPitLaps[0]} · ${
                  strategy.bestOneStop.gapToBestSec === 0
                    ? "Fastest"
                    : formatDeltaSec(strategy.bestOneStop.gapToBestSec, 2)
                }`
              : "Not feasible"}
          </p>
        </div>

        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">Best 2-stop</p>
          <p className="mt-1 text-xl font-bold text-text">
            {strategy.bestTwoStop
              ? strategy.bestTwoStop.compounds.map(compoundShort).join(" → ")
              : "—"}
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-text-3">
            {strategy.bestTwoStop
              ? `Pit L${strategy.bestTwoStop.optimalPitLaps.join(" / L")} · ${
                  strategy.bestTwoStop.gapToBestSec === 0
                    ? "Fastest"
                    : formatDeltaSec(strategy.bestTwoStop.gapToBestSec, 2)
                }`
              : "Not feasible"}
          </p>
        </div>

        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">1-stop vs 2-stop</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-text">
            {strategy.deltaOneVsTwoSec !== null
              ? formatDeltaSec(strategy.deltaOneVsTwoSec, 2)
              : "—"}
          </p>
          <p className="mt-0.5 text-xs text-text-3">
            {strategy.deltaOneVsTwoSec === null
              ? "—"
              : strategy.deltaOneVsTwoSec < 0
                ? "1-stop faster"
                : strategy.deltaOneVsTwoSec > 0
                  ? "2-stop faster"
                  : "Even"}
          </p>
        </div>
      </div>

      {gpRaceState?.data ? (
        <StrategyComparisonCard
          strategyState={state}
          raceData={gpRaceState.data}
          context="strategy"
          onSwitchTab={onOpenRaceTab}
        />
      ) : null}

      {!strategy.available ? (
        <div className="rounded-control border border-line bg-s2 p-4 text-sm text-text-2">
          Strategy estimate unavailable: {strategy.reason}
        </div>
      ) : (
        <>
          <section className="rounded-control bg-s2 p-4">
            <h3 className="type-title mb-3 text-text">Top strategy candidates & pit windows</h3>
            <div className="flex flex-col gap-3">
              {strategy.topStrategies.map((cand, idx) => (
                <div
                  key={`${cand.stops}-${cand.compounds.join("-")}-${idx}`}
                  className="rounded-control border border-line/60 bg-s1 p-3"
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="type-label text-text-3">#{idx + 1}</span>
                      <span className="text-sm font-semibold text-text">
                        {cand.stops}-stop
                      </span>
                      <div className="inline-flex items-center gap-1">
                        {cand.compounds.map((c, ci) => (
                          <span
                            key={`${c}-${ci}`}
                            className="inline-flex items-center gap-1 rounded bg-s2 px-1.5 py-0.5 text-xs font-medium text-text"
                          >
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: compoundColorVar(c) }}
                            />
                            {compoundShort(c)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        cand.gapToBestSec === 0 ? "text-green" : "text-text-2"
                      }`}
                    >
                      {cand.gapToBestSec === 0 ? "Optimal" : formatDeltaSec(cand.gapToBestSec, 2)}
                    </span>
                  </div>

                  <StintBar
                    stints={cand.compounds.map((c, ci) => ({
                      compound: c,
                      laps: cand.stintLengths[ci] ?? 0,
                      color: compoundColorVar(c),
                    }))}
                    pitWindows={cand.pitWindows}
                    totalLaps={strategy.raceLaps}
                    label={`${cand.stops}-stop strategy ${cand.compounds.join(" to ")}`}
                  />

                  <div className="mt-1 flex flex-wrap gap-3 text-xs tabular-nums text-text-3">
                    {cand.pitWindows.map((pw) => (
                      <span key={pw.stopIndex}>
                        Stop {pw.stopIndex}: L{pw.minLap}–L{pw.maxLap} (opt L{pw.optimalLap})
                      </span>
                    ))}
                    <span className="ml-auto">±{strategy.windowToleranceSec.toFixed(1)}s window</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="rounded-control bg-s2 p-4">
              <h3 className="type-title mb-3 text-text">Compound model inputs</h3>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-text-3">
                    <th className="py-1.5 pr-3 font-medium">Compound</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Base pace</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Deg slope</th>
                    <th className="py-1.5 text-right font-medium">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {(["SOFT", "MEDIUM", "HARD"] as const).map((c) => {
                    const row = strategy.compoundsUsed[c];
                    if (!row) return null;
                    return (
                      <tr key={c} className="border-b border-line/40">
                        <td className="py-1.5 pr-3">
                          <span className="inline-flex items-center gap-2 font-medium text-text">
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: compoundColorVar(c) }}
                            />
                            {c}
                          </span>
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                          {formatLapSec(row.basePaceSec)}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums text-text-2">
                          {formatSlopeSec(row.degSecPerLap)}
                        </td>
                        <td className="py-1.5 text-right text-xs text-text-3">
                          {row.synthesized ? "Synthesized offset" : "FP long runs"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>

            <section className="rounded-control bg-s2 p-4">
              <h3 className="type-title mb-3 text-text">Model assumptions & limits</h3>
              <ul className="list-disc space-y-1 pl-4 text-xs text-text-2">
                {strategy.assumptions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
