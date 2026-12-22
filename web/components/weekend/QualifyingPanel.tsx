import { useMemo, useState } from "react";
import { teamColorByName } from "../../theme/teams";
import type { AsyncState } from "../../useWeekend";
import {
  formatDeltaSec,
  formatGridDelta,
  formatLapSec,
  formatWeekendError,
  type QualifyingResponse,
} from "../../viewModel/weekend";
import { BarH } from "../charts/BarH";
import { WeatherStrip } from "./WeatherStrip";

interface QualifyingPanelProps {
  state: AsyncState<QualifyingResponse>;
}

type SectorKey = "s1" | "s2" | "s3";

export function QualifyingPanel({ state }: QualifyingPanelProps) {
  const [sector, setSector] = useState<SectorKey>("s1");
  const data = state.data;

  const sectorBars = useMemo(() => {
    if (!data) return [];
    const gapKey = sector === "s1" ? "s1Gap" : sector === "s2" ? "s2Gap" : "s3Gap";
    return data.drivers
      .filter((d) => d[gapKey] !== null)
      .sort((a, b) => (a[gapKey] ?? 999) - (b[gapKey] ?? 999))
      .slice(0, 10)
      .map((d) => {
        const g = d[gapKey]!;
        return {
          id: `${d.driverAbbr}-${sector}`,
          label: d.driverAbbr,
          value: Math.max(0.01, g),
          displayValue: g === 0 ? "Purple" : formatDeltaSec(g),
          color: g === 0 ? "var(--color-purple)" : teamColorByName(d.teamName),
          stripColor: teamColorByName(d.teamName),
        };
      });
  }, [data, sector]);

  if (state.status === "loading") {
    return <p role="status" className="p-4 text-sm text-text-3">Loading qualifying analysis…</p>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-s2 p-4 text-sm text-red">
        <span>Failed to load qualifying analysis: {formatWeekendError(state.error)}</span>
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
  if (!data) {
    return (
      <p className="rounded-control bg-s2 p-4 text-sm text-text-2">
        No qualifying session data available for this round.
      </p>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
      <WeatherStrip weather={data.weather} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">Pole lap</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-purple">
            {formatLapSec(data.poleSec)}
          </p>
          <p className="mt-0.5 text-xs text-text-3">
            {data.drivers[0]?.driverAbbr ?? "—"} · {data.drivers[0]?.teamName ?? "—"}
          </p>
        </div>
        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">Theoretical best</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-text">
            {formatLapSec(data.theoreticalBestSec)}
          </p>
          <p className="mt-0.5 text-xs tabular-nums text-text-3">
            S1 {formatLapSec(data.purpleS1)} · S2 {formatLapSec(data.purpleS2)} · S3{" "}
            {formatLapSec(data.purpleS3)}
          </p>
        </div>
        <div className="rounded-control bg-s2 p-3">
          <p className="type-label text-text-3">Starting grid</p>
          <p className="mt-1 text-lg font-bold text-text">
            {data.hasOfficialGrid ? "Actual post-penalty" : "Qualifying order only"}
          </p>
          <p className="mt-0.5 text-xs text-text-3">
            {data.hasOfficialGrid
              ? "From OpenF1 official grid"
              : "Grid penalties not published yet"}
          </p>
        </div>
      </div>

      <section className="rounded-control bg-s2 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="type-title text-text">Sector gap to purple (top 10)</h3>
          <div className="flex gap-1.5">
            {(["s1", "s2", "s3"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sector === s}
                onClick={() => setSector(s)}
                className={`type-label h-7 rounded-control border px-2.5 uppercase ${
                  sector === s
                    ? "border-accent bg-s1 text-text"
                    : "border-line text-text-2 hover:border-accent-hover"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
        <BarH items={sectorBars} emptyText="No sector data recorded." />
      </section>

      <section className="rounded-control bg-s2 p-4">
        <h3 className="type-title mb-3 text-text">Qualifying progression & ideal lap</h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs text-text-3">
                <th className="py-2 pr-2 font-medium">Pos</th>
                <th className="py-2 pr-3 font-medium">Driver</th>
                <th className="py-2 pr-2 text-right font-medium">Q1</th>
                <th className="py-2 pr-2 text-right font-medium">Q2</th>
                <th className="py-2 pr-2 text-right font-medium">Q3</th>
                <th className="py-2 pr-2 text-right font-medium">Gap</th>
                <th className="py-2 pr-2 text-right font-medium">Ideal</th>
                <th className="py-2 pr-2 text-right font-medium">Pot. gain</th>
                <th className="py-2 text-right font-medium">Grid</th>
              </tr>
            </thead>
            <tbody>
              {data.drivers.map((d) => {
                const delta = formatGridDelta(d.gridDelta);
                const deltaColor =
                  delta.tone === "green"
                    ? "text-green"
                    : delta.tone === "red"
                      ? "text-red"
                      : "text-text-3";
                return (
                  <tr key={d.driverNumber} className="border-b border-line/40">
                    <td className="py-1.5 pr-2 tabular-nums text-text-2">
                      {d.position ?? "—"}
                    </td>
                    <td className="py-1.5 pr-3">
                      <span
                        className="inline-flex items-center gap-2 font-medium text-text"
                        title={`${d.fullName} · ${d.teamName}`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-4 w-[3px] rounded-full"
                          style={{ backgroundColor: teamColorByName(d.teamName) }}
                        />
                        {d.driverAbbr}
                      </span>
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                      {formatLapSec(d.q1Sec)}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                      {formatLapSec(d.q2Sec)}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums font-medium text-text">
                      {formatLapSec(d.q3Sec)}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                      {d.gapToPoleSec === 0 ? "Pole" : formatDeltaSec(d.gapToPoleSec)}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-2">
                      {formatLapSec(d.idealLapSec)}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums text-text-3">
                      {d.potentialGainSec !== null ? `-${d.potentialGainSec.toFixed(3)}s` : "—"}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {d.gridPosition !== null ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-text">P{d.gridPosition}</span>
                          <span className={`text-xs ${deltaColor}`}>({delta.text})</span>
                        </span>
                      ) : (
                        <span className="text-text-3">—</span>
                      )}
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
