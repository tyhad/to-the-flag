/**
 * Pure Qualifying analysis: Q1/Q2/Q3 progression, sector gaps, ideal lap, and grid delta.
 */
import { parseIsoUtcMs } from "./laps";
import type { SessionBundle, SessionMeta, SessionRaceControl } from "./weekendTypes";

export interface PhaseWindow {
  startMs: number;
  endMs: number;
}

export interface QualifyingDriverSummary {
  driverNumber: number;
  driverAbbr: string;
  fullName: string;
  teamName: string;
  position: number | null;
  gridPosition: number | null;
  gridDelta: number | null;
  q1Sec: number | null;
  q2Sec: number | null;
  q3Sec: number | null;
  bestSec: number | null;
  gapToPoleSec: number | null;
  deltaQ1toQ2: number | null;
  deltaQ2toQ3: number | null;
  eliminatedIn: "Q1" | "Q2" | null;
  bestS1: number | null;
  bestS2: number | null;
  bestS3: number | null;
  s1Gap: number | null;
  s2Gap: number | null;
  s3Gap: number | null;
  idealLapSec: number | null;
  potentialGainSec: number | null;
}

export interface QualifyingAnalysis {
  session: SessionMeta;
  poleSec: number | null;
  purpleS1: number | null;
  purpleS2: number | null;
  purpleS3: number | null;
  theoreticalBestSec: number | null;
  hasOfficialGrid: boolean;
  drivers: QualifyingDriverSummary[];
}

const POST_CHEQUERED_GRACE_MS = 150_000;

export function extractQualifyingPhaseWindows(
  raceControl: readonly SessionRaceControl[],
): Map<1 | 2 | 3, PhaseWindow> {
  const raw = new Map<1 | 2 | 3, PhaseWindow>();
  for (const rc of raceControl) {
    if (rc.qualifyingPhase !== 1 && rc.qualifyingPhase !== 2 && rc.qualifyingPhase !== 3) continue;
    const ms = parseIsoUtcMs(rc.date);
    if (ms === null) continue;
    const existing = raw.get(rc.qualifyingPhase);
    if (!existing) {
      raw.set(rc.qualifyingPhase, { startMs: ms, endMs: ms });
    } else {
      if (ms < existing.startMs) existing.startMs = ms;
      if (ms > existing.endMs) existing.endMs = ms;
    }
  }

  const out = new Map<1 | 2 | 3, PhaseWindow>();
  const phases: readonly (1 | 2 | 3)[] = [1, 2, 3];
  for (const phase of phases) {
    const cur = raw.get(phase);
    if (!cur) continue;
    let endMs = cur.endMs + POST_CHEQUERED_GRACE_MS;
    const next = phase < 3 ? raw.get((phase + 1) as 2 | 3) : undefined;
    if (next && endMs >= next.startMs) {
      endMs = Math.max(cur.endMs, next.startMs - 1);
    }
    out.set(phase, { startMs: cur.startMs, endMs });
  }
  return out;
}

function minOrNull(vals: readonly number[]): number | null {
  if (vals.length === 0) return null;
  let best = vals[0]!;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i]! < best) best = vals[i]!;
  }
  return best;
}

export function analyzeQualifyingSession(bundle: SessionBundle): QualifyingAnalysis {
  const windows = extractQualifyingPhaseWindows(bundle.raceControl);
  const resultMap = new Map(bundle.results.map((r) => [r.driverNumber, r]));
  const gridMap = new Map(bundle.startingGrid.map((g) => [g.driverNumber, g]));

  // Pre-collect per-driver laps and sector bests.
  const lapsByDrv = new Map<number, typeof bundle.laps>();
  for (const lap of bundle.laps) {
    const list = lapsByDrv.get(lap.driverNumber) ?? [];
    list.push(lap);
    lapsByDrv.set(lap.driverNumber, list);
  }

  const driverNums = new Set<number>([
    ...bundle.drivers.map((d) => d.driverNumber),
    ...bundle.results.map((r) => r.driverNumber),
  ]);
  const driverMap = new Map(bundle.drivers.map((d) => [d.driverNumber, d]));

  const summaries: QualifyingDriverSummary[] = [];

  for (const dn of driverNums) {
    const d = driverMap.get(dn);
    const res = resultMap.get(dn);
    const grid = gridMap.get(dn);
    const drvLaps = lapsByDrv.get(dn) ?? [];

    const phaseBest = (phase: 1 | 2 | 3): number | null => {
      const span = windows.get(phase);
      if (!span) return null;
      const times: number[] = [];
      for (const lp of drvLaps) {
        if (lp.isPitOutLap || lp.lapDuration === null || lp.lapDuration <= 0) continue;
        const ms = parseIsoUtcMs(lp.dateStart);
        if (ms !== null && ms >= span.startMs && ms <= span.endMs) {
          times.push(lp.lapDuration);
        }
      }
      return minOrNull(times);
    };

    const q1Sec = res?.q1Sec ?? phaseBest(1);
    const q2Sec = res?.q2Sec ?? phaseBest(2);
    const q3Sec = res?.q3Sec ?? phaseBest(3);

    const segTimes = [q1Sec, q2Sec, q3Sec].filter((v): v is number => v !== null && v > 0);
    const timedLapBest = minOrNull(
      drvLaps
        .filter((lp) => !lp.isPitOutLap && lp.lapDuration !== null && lp.lapDuration > 0)
        .map((lp) => lp.lapDuration!),
    );
    const bestSec = minOrNull(segTimes) ?? res?.durationSec ?? timedLapBest;

    const validSectorLaps = drvLaps.filter((lp) => !lp.isPitOutLap);
    const bestS1 = minOrNull(
      validSectorLaps
        .map((lp) => lp.durationSector1)
        .filter((v): v is number => v !== null && v > 0),
    );
    const bestS2 = minOrNull(
      validSectorLaps
        .map((lp) => lp.durationSector2)
        .filter((v): v is number => v !== null && v > 0),
    );
    const bestS3 = minOrNull(
      validSectorLaps
        .map((lp) => lp.durationSector3)
        .filter((v): v is number => v !== null && v > 0),
    );

    const idealLapSec =
      bestS1 !== null && bestS2 !== null && bestS3 !== null ? bestS1 + bestS2 + bestS3 : null;
    const bestFullSectorLap = minOrNull(
      validSectorLaps
        .filter(
          (lp) =>
            lp.lapDuration !== null &&
            lp.lapDuration > 0 &&
            lp.durationSector1 !== null &&
            lp.durationSector1 > 0 &&
            lp.durationSector2 !== null &&
            lp.durationSector2 > 0 &&
            lp.durationSector3 !== null &&
            lp.durationSector3 > 0,
        )
        .map((lp) => lp.lapDuration!),
    );
    const potentialGainSec =
      idealLapSec !== null && bestFullSectorLap !== null
        ? Math.max(0, bestFullSectorLap - idealLapSec)
        : null;

    const position = res?.position ?? null;
    const gridPosition = grid?.position ?? null;
    // Negative gridDelta means driver dropped spots (e.g. Q P1 -> Grid P6 => -5).
    const gridDelta = position !== null && gridPosition !== null ? position - gridPosition : null;

    const eliminatedIn: "Q1" | "Q2" | null =
      q2Sec === null && q3Sec === null && q1Sec !== null
        ? "Q1"
        : q3Sec === null && q2Sec !== null
          ? "Q2"
          : null;

    summaries.push({
      driverNumber: dn,
      driverAbbr: d?.driverAbbr ?? String(dn),
      fullName: d?.fullName ?? d?.driverAbbr ?? String(dn),
      teamName: d?.teamName ?? "Unknown",
      position,
      gridPosition,
      gridDelta,
      q1Sec,
      q2Sec,
      q3Sec,
      bestSec,
      gapToPoleSec: null,
      deltaQ1toQ2: q1Sec !== null && q2Sec !== null ? q2Sec - q1Sec : null,
      deltaQ2toQ3: q2Sec !== null && q3Sec !== null ? q3Sec - q2Sec : null,
      eliminatedIn,
      bestS1,
      bestS2,
      bestS3,
      s1Gap: null,
      s2Gap: null,
      s3Gap: null,
      idealLapSec,
      potentialGainSec,
    });
  }

  const poleSec = minOrNull(
    summaries.map((s) => s.bestSec).filter((v): v is number => v !== null),
  );
  const purpleS1 = minOrNull(
    summaries.map((s) => s.bestS1).filter((v): v is number => v !== null),
  );
  const purpleS2 = minOrNull(
    summaries.map((s) => s.bestS2).filter((v): v is number => v !== null),
  );
  const purpleS3 = minOrNull(
    summaries.map((s) => s.bestS3).filter((v): v is number => v !== null),
  );
  const theoreticalBestSec =
    purpleS1 !== null && purpleS2 !== null && purpleS3 !== null
      ? purpleS1 + purpleS2 + purpleS3
      : null;

  for (const s of summaries) {
    if (poleSec !== null && s.bestSec !== null) s.gapToPoleSec = s.bestSec - poleSec;
    if (purpleS1 !== null && s.bestS1 !== null) s.s1Gap = s.bestS1 - purpleS1;
    if (purpleS2 !== null && s.bestS2 !== null) s.s2Gap = s.bestS2 - purpleS2;
    if (purpleS3 !== null && s.bestS3 !== null) s.s3Gap = s.bestS3 - purpleS3;
  }

  summaries.sort((a, b) => {
    const posA = a.position ?? 999;
    const posB = b.position ?? 999;
    if (posA !== posB) return posA - posB;
    const tA = a.bestSec ?? 9999;
    const tB = b.bestSec ?? 9999;
    return tA - tB;
  });

  return {
    session: bundle.session,
    poleSec,
    purpleS1,
    purpleS2,
    purpleS3,
    theoreticalBestSec,
    hasOfficialGrid: bundle.startingGrid.length > 0,
    drivers: summaries,
  };
}
