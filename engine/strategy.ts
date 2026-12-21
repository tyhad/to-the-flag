/**
 * Pure pre-race strategy estimator: 1-stop vs 2-stop total race time and pit windows.
 * Outputs are labeled "Estimate (indicative)". Never used by the championship odds model.
 */
import type { DryCompound } from "./weekendTypes";

export interface CompoundModelInput {
  basePaceSec: number;
  degSecPerLap: number;
  stintCount: number;
}

export interface StrategyInput {
  raceLaps: number;
  pitLossSec: number;
  compounds: Partial<Record<DryCompound, CompoundModelInput>>;
  windowToleranceSec?: number;
  minStintLaps?: number;
  /** FP thermal-degradation window in laps before steady-state mechanical wear damping applies. */
  thermalHorizonLaps?: number;
  /** Marginal wear multiplier beyond `thermalHorizonLaps` (default 0.5 from 2026 FP-vs-Race ratio). */
  postThermalDegRatio?: number;
}

export interface PitWindow {
  stopIndex: number;
  optimalLap: number;
  minLap: number;
  maxLap: number;
}

export interface StrategyCandidate {
  stops: 1 | 2;
  compounds: DryCompound[];
  optimalPitLaps: number[];
  stintLengths: number[];
  totalTimeSec: number;
  gapToBestSec: number;
  pitWindows: PitWindow[];
}

export interface StrategyResult {
  available: boolean;
  reason?: string;
  label: "Estimate (indicative)";
  raceLaps: number;
  pitLossSec: number;
  windowToleranceSec: number;
  compoundsUsed: Record<DryCompound, { basePaceSec: number; degSecPerLap: number; synthesized: boolean }>;
  synthesizedCompounds: DryCompound[];
  bestOverall: StrategyCandidate | null;
  bestOneStop: StrategyCandidate | null;
  bestTwoStop: StrategyCandidate | null;
  deltaOneVsTwoSec: number | null;
  topStrategies: StrategyCandidate[];
  assumptions: string[];
}

const DRY_ORDER: readonly DryCompound[] = ["SOFT", "MEDIUM", "HARD"];
const MIN_EFFECTIVE_DEG = 0.01;
const DEFAULT_THERMAL_HORIZON_LAPS = 14;
const DEFAULT_POST_THERMAL_DEG_RATIO = 0.5;

// Conservative fallback offsets relative to MEDIUM when FP long-run data is missing a compound.
const RELATIVE_TO_MEDIUM: Record<DryCompound, { paceOffsetSec: number; degOffsetSec: number }> = {
  SOFT: { paceOffsetSec: -0.45, degOffsetSec: 0.03 },
  MEDIUM: { paceOffsetSec: 0, degOffsetSec: 0 },
  HARD: { paceOffsetSec: 0.4, degOffsetSec: -0.025 },
};

function maxStintFraction(c: DryCompound): number {
  if (c === "SOFT") return 0.48;
  if (c === "MEDIUM") return 0.68;
  return 0.88;
}

function stintTime(
  length: number,
  pace: number,
  deg: number,
  thermalHorizonLaps: number,
  postThermalDegRatio: number,
): number {
  if (length <= thermalHorizonLaps + 1) {
    return length * pace + deg * ((length * (length - 1)) / 2);
  }
  const h = thermalHorizonLaps;
  const m = length - 1 - h;
  const wear = ((h + 1) * h) / 2 + m * h + postThermalDegRatio * ((m * (m + 1)) / 2);
  return length * pace + deg * wear;
}

function resolveCompounds(
  raw: Partial<Record<DryCompound, CompoundModelInput>>,
): {
  resolved: Record<DryCompound, { basePaceSec: number; degSecPerLap: number; synthesized: boolean }>;
  synthesized: DryCompound[];
} | null {
  const present = DRY_ORDER.filter((c) => raw[c] !== undefined);
  if (present.length === 0) return null;

  // Estimate an anchor MEDIUM pace and deg from whichever dry compounds exist.
  const anchorCompound: DryCompound = raw.MEDIUM ? "MEDIUM" : present[0]!;
  const anchor = raw[anchorCompound]!;
  const medPace = anchor.basePaceSec - RELATIVE_TO_MEDIUM[anchorCompound].paceOffsetSec;
  const medDeg = Math.max(
    MIN_EFFECTIVE_DEG,
    anchor.degSecPerLap - RELATIVE_TO_MEDIUM[anchorCompound].degOffsetSec,
  );

  const synthesized: DryCompound[] = [];
  const resolved = {} as Record<
    DryCompound,
    { basePaceSec: number; degSecPerLap: number; synthesized: boolean }
  >;

  for (const c of DRY_ORDER) {
    const entry = raw[c];
    if (entry) {
      resolved[c] = {
        basePaceSec: entry.basePaceSec,
        degSecPerLap: Math.max(MIN_EFFECTIVE_DEG, entry.degSecPerLap),
        synthesized: false,
      };
    } else {
      synthesized.push(c);
      resolved[c] = {
        basePaceSec: medPace + RELATIVE_TO_MEDIUM[c].paceOffsetSec,
        degSecPerLap: Math.max(MIN_EFFECTIVE_DEG, medDeg + RELATIVE_TO_MEDIUM[c].degOffsetSec),
        synthesized: true,
      };
    }
  }
  return { resolved, synthesized };
}

export function estimatePreRaceStrategy(input: StrategyInput): StrategyResult {
  const raceLaps = Math.max(0, Math.round(input.raceLaps));
  const pitLossSec = input.pitLossSec;
  const windowToleranceSec = input.windowToleranceSec ?? 1.5;
  const minStintLaps = Math.max(2, input.minStintLaps ?? 6);
  const thermalHorizonLaps = Math.max(1, Math.round(input.thermalHorizonLaps ?? DEFAULT_THERMAL_HORIZON_LAPS));
  const postThermalDegRatio = Math.max(0, input.postThermalDegRatio ?? DEFAULT_POST_THERMAL_DEG_RATIO);

  const empty = (reason: string): StrategyResult => ({
    available: false,
    reason,
    label: "Estimate (indicative)",
    raceLaps,
    pitLossSec,
    windowToleranceSec,
    compoundsUsed: {} as StrategyResult["compoundsUsed"],
    synthesizedCompounds: [],
    bestOverall: null,
    bestOneStop: null,
    bestTwoStop: null,
    deltaOneVsTwoSec: null,
    topStrategies: [],
    assumptions: [],
  });

  if (raceLaps < minStintLaps * 2) {
    return empty("Race lap count is too short for strategy estimation.");
  }
  if (!Number.isFinite(pitLossSec) || pitLossSec <= 0) {
    return empty("Circuit pit-loss estimate is unavailable.");
  }

  const compoundSet = resolveCompounds(input.compounds);
  if (!compoundSet) {
    return empty("No dry-compound FP long-run data available.");
  }

  const { resolved, synthesized } = compoundSet;
  const maxStint: Record<DryCompound, number> = {
    SOFT: Math.max(minStintLaps, Math.round(raceLaps * maxStintFraction("SOFT"))),
    MEDIUM: Math.max(minStintLaps, Math.round(raceLaps * maxStintFraction("MEDIUM"))),
    HARD: Math.max(minStintLaps, Math.round(raceLaps * maxStintFraction("HARD"))),
  };

  const candidates: StrategyCandidate[] = [];

  // 1-stop strategies: must use 2 distinct dry compounds.
  for (const c1 of DRY_ORDER) {
    for (const c2 of DRY_ORDER) {
      if (c1 === c2) continue;
      const m1 = resolved[c1];
      const m2 = resolved[c2];
      const minP = minStintLaps;
      const maxP = raceLaps - minStintLaps;
      let bestP = -1;
      let bestTime = Infinity;
      const times = new Map<number, number>();

      for (let p1 = minP; p1 <= maxP; p1++) {
        const l1 = p1;
        const l2 = raceLaps - p1;
        if (l1 > maxStint[c1] || l2 > maxStint[c2]) continue;
        const t =
          stintTime(l1, m1.basePaceSec, m1.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
          stintTime(l2, m2.basePaceSec, m2.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
          pitLossSec;
        times.set(p1, t);
        if (t < bestTime) {
          bestTime = t;
          bestP = p1;
        }
      }

      if (bestP === -1) continue;
      const inWindow = [...times.entries()]
        .filter(([, t]) => t <= bestTime + windowToleranceSec)
        .map(([p]) => p);
      candidates.push({
        stops: 1,
        compounds: [c1, c2],
        optimalPitLaps: [bestP],
        stintLengths: [bestP, raceLaps - bestP],
        totalTimeSec: bestTime,
        gapToBestSec: 0,
        pitWindows: [
          {
            stopIndex: 1,
            optimalLap: bestP,
            minLap: Math.min(...inWindow),
            maxLap: Math.max(...inWindow),
          },
        ],
      });
    }
  }

  // 2-stop strategies: must use at least 2 distinct dry compounds.
  for (const c1 of DRY_ORDER) {
    for (const c2 of DRY_ORDER) {
      for (const c3 of DRY_ORDER) {
        if (c1 === c2 && c2 === c3) continue;
        const m1 = resolved[c1];
        const m2 = resolved[c2];
        const m3 = resolved[c3];
        let bestP1 = -1;
        let bestP2 = -1;
        let bestTime = Infinity;

        for (let p1 = minStintLaps; p1 <= Math.min(maxStint[c1], raceLaps - 2 * minStintLaps); p1++) {
          const t1 = stintTime(p1, m1.basePaceSec, m1.degSecPerLap, thermalHorizonLaps, postThermalDegRatio);
          for (let l2 = minStintLaps; l2 <= Math.min(maxStint[c2], raceLaps - p1 - minStintLaps); l2++) {
            const p2 = p1 + l2;
            const l3 = raceLaps - p2;
            if (l3 > maxStint[c3]) continue;
            const t =
              t1 +
              stintTime(l2, m2.basePaceSec, m2.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
              stintTime(l3, m3.basePaceSec, m3.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
              2 * pitLossSec;
            if (t < bestTime) {
              bestTime = t;
              bestP1 = p1;
              bestP2 = p2;
            }
          }
        }

        if (bestP1 === -1) continue;

        // Vary each stop independently while holding the other at optimum to derive pit window.
        const win1: number[] = [];
        for (let p1 = minStintLaps; p1 <= bestP2 - minStintLaps; p1++) {
          const l1 = p1;
          const l2 = bestP2 - p1;
          const l3 = raceLaps - bestP2;
          if (l1 > maxStint[c1] || l2 > maxStint[c2] || l3 > maxStint[c3]) continue;
          const t =
            stintTime(l1, m1.basePaceSec, m1.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
            stintTime(l2, m2.basePaceSec, m2.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
            stintTime(l3, m3.basePaceSec, m3.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
            2 * pitLossSec;
          if (t <= bestTime + windowToleranceSec) win1.push(p1);
        }

        const win2: number[] = [];
        for (let p2 = bestP1 + minStintLaps; p2 <= raceLaps - minStintLaps; p2++) {
          const l1 = bestP1;
          const l2 = p2 - bestP1;
          const l3 = raceLaps - p2;
          if (l1 > maxStint[c1] || l2 > maxStint[c2] || l3 > maxStint[c3]) continue;
          const t =
            stintTime(l1, m1.basePaceSec, m1.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
            stintTime(l2, m2.basePaceSec, m2.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
            stintTime(l3, m3.basePaceSec, m3.degSecPerLap, thermalHorizonLaps, postThermalDegRatio) +
            2 * pitLossSec;
          if (t <= bestTime + windowToleranceSec) win2.push(p2);
        }

        candidates.push({
          stops: 2,
          compounds: [c1, c2, c3],
          optimalPitLaps: [bestP1, bestP2],
          stintLengths: [bestP1, bestP2 - bestP1, raceLaps - bestP2],
          totalTimeSec: bestTime,
          gapToBestSec: 0,
          pitWindows: [
            {
              stopIndex: 1,
              optimalLap: bestP1,
              minLap: win1.length ? Math.min(...win1) : bestP1,
              maxLap: win1.length ? Math.max(...win1) : bestP1,
            },
            {
              stopIndex: 2,
              optimalLap: bestP2,
              minLap: win2.length ? Math.min(...win2) : bestP2,
              maxLap: win2.length ? Math.max(...win2) : bestP2,
            },
          ],
        });
      }
    }
  }

  if (candidates.length === 0) {
    return empty("No valid 1-stop or 2-stop strategy fits the stint constraints.");
  }

  candidates.sort((a, b) => a.totalTimeSec - b.totalTimeSec);
  const bestTime = candidates[0]!.totalTimeSec;
  for (const c of candidates) {
    c.gapToBestSec = c.totalTimeSec - bestTime;
  }

  const bestOneStop = candidates.find((c) => c.stops === 1) ?? null;
  const bestTwoStop = candidates.find((c) => c.stops === 2) ?? null;
  const deltaOneVsTwoSec =
    bestOneStop && bestTwoStop ? bestOneStop.totalTimeSec - bestTwoStop.totalTimeSec : null;

  const assumptions = [
    "Assumes dry race conditions with at least 2 distinct dry compounds used.",
    `Degradation is linear through L${thermalHorizonLaps} (FP thermal horizon), then ${postThermalDegRatio}× for steady-state wear (floored at 0.01 s/lap).`,
    `Stint caps: SOFT <= ${maxStint.SOFT}, MEDIUM <= ${maxStint.MEDIUM}, HARD <= ${maxStint.HARD} laps.`,
    "Does not model traffic, undercut warm-up, track evolution, or Safety Car windows.",
  ];
  const smallSample = DRY_ORDER.filter((c) => {
    const entry = input.compounds[c];
    return entry !== undefined && entry.stintCount > 0 && entry.stintCount <= 2;
  });
  if (smallSample.length > 0) {
    assumptions.push(
      `Small-sample FP compounds (≤ 2 stints: ${smallSample.join(", ")}) are shrunk toward conservative relative offsets.`,
    );
  }
  if (synthesized.length > 0) {
    assumptions.push(
      `Synthesized from relative offsets (missing FP long-run data): ${synthesized.join(", ")}.`,
    );
  }

  return {
    available: true,
    label: "Estimate (indicative)",
    raceLaps,
    pitLossSec,
    windowToleranceSec,
    compoundsUsed: resolved,
    synthesizedCompounds: synthesized,
    bestOverall: candidates[0]!,
    bestOneStop,
    bestTwoStop,
    deltaOneVsTwoSec,
    topStrategies: candidates.slice(0, 6),
    assumptions,
  };
}
