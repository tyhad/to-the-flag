/**
 * Pure FP long-run pace analysis with per-circuit fuel correction.
 *
 * Fuel correction formula (2026+ energy-limited regulations ~70 kg race load):
 *   fuelPerLapSec = fuelEffectSecPerKg * (raceFuelKg / raceLaps)
 *
 * Default values are parameterized and calibrated against 2026 data in `docs/STRATEGY.md`.
 */
import { cleanSessionLaps, isDryCompound, mean, median, type CleanLap } from "./laps";
import type { DryCompound, SessionBundle } from "./weekendTypes";

export interface FuelCorrectionParams {
  /** Weight sensitivity in seconds per kg of fuel per lap (typical range 0.03–0.04 s/kg). */
  fuelEffectSecPerKg: number;
  /** Target race starting fuel mass in kg (~70 kg under 2026 regulations). */
  raceFuelKg: number;
  /** Scheduled race lap count for the circuit. */
  raceLaps: number;
}

export const DEFAULT_FUEL_PARAMS: FuelCorrectionParams = {
  fuelEffectSecPerKg: 0.035,
  raceFuelKg: 70,
  raceLaps: 57,
};

export function resolveFuelParams(partial?: Partial<FuelCorrectionParams>): FuelCorrectionParams {
  return {
    fuelEffectSecPerKg: partial?.fuelEffectSecPerKg ?? DEFAULT_FUEL_PARAMS.fuelEffectSecPerKg,
    raceFuelKg: partial?.raceFuelKg ?? DEFAULT_FUEL_PARAMS.raceFuelKg,
    raceLaps: Math.max(1, partial?.raceLaps ?? DEFAULT_FUEL_PARAMS.raceLaps),
  };
}

export function fuelCorrectionPerLap(params: FuelCorrectionParams): number {
  return params.fuelEffectSecPerKg * (params.raceFuelKg / Math.max(1, params.raceLaps));
}

export interface LongRunPoint {
  lapOffset: number;
  lapNumber: number;
  rawSec: number;
  correctedSec: number;
}

export interface LongRunStint {
  sessionKey: number;
  sessionType: string;
  driverNumber: number;
  driverAbbr: string;
  teamName: string;
  stintNumber: number;
  compound: DryCompound;
  startLap: number;
  endLap: number;
  lapCount: number;
  tyreAgeAtStart: number;
  rawMeanSec: number;
  rawMedianSec: number;
  correctedMeanSec: number;
  correctedMedianSec: number;
  points: LongRunPoint[];
}

export interface DriverCompoundPace {
  driverAbbr: string;
  teamName: string;
  compound: DryCompound;
  lapCount: number;
  stintCount: number;
  rawMeanSec: number;
  correctedMeanSec: number;
  correctedMedianSec: number;
  gapToFastestSec: number;
}

export interface TeamCompoundPace {
  teamName: string;
  compound: DryCompound;
  lapCount: number;
  stintCount: number;
  driverCount: number;
  correctedMeanSec: number;
  gapToFastestSec: number;
}

export interface LongRunAnalysis {
  fuelParams: FuelCorrectionParams;
  fuelPerLapSec: number;
  label: "Fuel-corrected (estimate)";
  stints: LongRunStint[];
  byDriverCompound: DriverCompoundPace[];
  byTeamCompound: TeamCompoundPace[];
}

export function collectLongRunStints(
  bundles: readonly SessionBundle[],
  options?: { minStintLaps?: number; fuel?: Partial<FuelCorrectionParams>; outlierThreshold?: number },
): { fuelParams: FuelCorrectionParams; fuelPerLapSec: number; stints: LongRunStint[] } {
  const minStintLaps = options?.minStintLaps ?? 5;
  const fuelParams = resolveFuelParams(options?.fuel);
  const fuelPerLapSec = fuelCorrectionPerLap(fuelParams);
  const stints: LongRunStint[] = [];

  for (const bundle of bundles) {
    const cleaned = cleanSessionLaps(bundle, { outlierThreshold: options?.outlierThreshold });
    const grouped = new Map<string, CleanLap[]>();
    for (const lap of cleaned.laps) {
      if (!isDryCompound(lap.compound)) continue;
      const key = `${lap.driverNumber}:${lap.stintNumber}`;
      const list = grouped.get(key) ?? [];
      list.push(lap);
      grouped.set(key, list);
    }

    for (const group of grouped.values()) {
      if (group.length < minStintLaps) continue;
      group.sort((a, b) => a.lapNumber - b.lapNumber);
      const first = group[0]!;
      const last = group[group.length - 1]!;
      const compound = first.compound as DryCompound;

      const points: LongRunPoint[] = group.map((lap) => {
        const lapOffset = lap.lapNumber - first.lapNumber;
        return {
          lapOffset,
          lapNumber: lap.lapNumber,
          rawSec: lap.lapDuration,
          correctedSec: lap.lapDuration + lapOffset * fuelPerLapSec,
        };
      });

      const rawVals = points.map((p) => p.rawSec);
      const corrVals = points.map((p) => p.correctedSec);
      stints.push({
        sessionKey: bundle.session.sessionKey,
        sessionType: bundle.session.sessionType,
        driverNumber: first.driverNumber,
        driverAbbr: first.driverAbbr,
        teamName: first.teamName,
        stintNumber: first.stintNumber,
        compound,
        startLap: first.lapNumber,
        endLap: last.lapNumber,
        lapCount: group.length,
        tyreAgeAtStart: first.tyreAgeAtStart,
        rawMeanSec: mean(rawVals)!,
        rawMedianSec: median(rawVals)!,
        correctedMeanSec: mean(corrVals)!,
        correctedMedianSec: median(corrVals)!,
        points,
      });
    }
  }

  return { fuelParams, fuelPerLapSec, stints };
}

export function analyzeLongRuns(
  bundle: SessionBundle,
  options?: { minStintLaps?: number; fuel?: Partial<FuelCorrectionParams>; outlierThreshold?: number },
): LongRunAnalysis {
  const { fuelParams, fuelPerLapSec, stints } = collectLongRunStints([bundle], options);

  // Driver + compound aggregation (weighted mean across qualifying stints).
  const drvGroups = new Map<string, LongRunStint[]>();
  for (const s of stints) {
    const k = `${s.compound}:${s.driverAbbr}`;
    const list = drvGroups.get(k) ?? [];
    list.push(s);
    drvGroups.set(k, list);
  }

  const byDriverCompound: DriverCompoundPace[] = [];
  for (const group of drvGroups.values()) {
    const first = group[0]!;
    const totalLaps = group.reduce((acc, s) => acc + s.lapCount, 0);
    const rawMean = group.reduce((acc, s) => acc + s.rawMeanSec * s.lapCount, 0) / totalLaps;
    const corrMean = group.reduce((acc, s) => acc + s.correctedMeanSec * s.lapCount, 0) / totalLaps;
    const corrVals = group.flatMap((s) => s.points.map((p) => p.correctedSec));
    byDriverCompound.push({
      driverAbbr: first.driverAbbr,
      teamName: first.teamName,
      compound: first.compound,
      lapCount: totalLaps,
      stintCount: group.length,
      rawMeanSec: rawMean,
      correctedMeanSec: corrMean,
      correctedMedianSec: median(corrVals)!,
      gapToFastestSec: 0,
    });
  }

  // Team + compound aggregation.
  const teamGroups = new Map<string, LongRunStint[]>();
  for (const s of stints) {
    const k = `${s.compound}:${s.teamName}`;
    const list = teamGroups.get(k) ?? [];
    list.push(s);
    teamGroups.set(k, list);
  }

  const byTeamCompound: TeamCompoundPace[] = [];
  for (const group of teamGroups.values()) {
    const first = group[0]!;
    const totalLaps = group.reduce((acc, s) => acc + s.lapCount, 0);
    const corrMean = group.reduce((acc, s) => acc + s.correctedMeanSec * s.lapCount, 0) / totalLaps;
    const drivers = new Set(group.map((s) => s.driverAbbr));
    byTeamCompound.push({
      teamName: first.teamName,
      compound: first.compound,
      lapCount: totalLaps,
      stintCount: group.length,
      driverCount: drivers.size,
      correctedMeanSec: corrMean,
      gapToFastestSec: 0,
    });
  }

  // Compute gap to fastest per compound and sort.
  const fastestDriver = new Map<DryCompound, number>();
  for (const r of byDriverCompound) {
    const cur = fastestDriver.get(r.compound);
    if (cur === undefined || r.correctedMeanSec < cur) fastestDriver.set(r.compound, r.correctedMeanSec);
  }
  for (const r of byDriverCompound) {
    r.gapToFastestSec = r.correctedMeanSec - (fastestDriver.get(r.compound) ?? r.correctedMeanSec);
  }
  byDriverCompound.sort((a, b) => a.compound.localeCompare(b.compound) || a.correctedMeanSec - b.correctedMeanSec);

  const fastestTeam = new Map<DryCompound, number>();
  for (const r of byTeamCompound) {
    const cur = fastestTeam.get(r.compound);
    if (cur === undefined || r.correctedMeanSec < cur) fastestTeam.set(r.compound, r.correctedMeanSec);
  }
  for (const r of byTeamCompound) {
    r.gapToFastestSec = r.correctedMeanSec - (fastestTeam.get(r.compound) ?? r.correctedMeanSec);
  }
  byTeamCompound.sort((a, b) => a.compound.localeCompare(b.compound) || a.correctedMeanSec - b.correctedMeanSec);

  return {
    fuelParams,
    fuelPerLapSec,
    label: "Fuel-corrected (estimate)",
    stints,
    byDriverCompound,
    byTeamCompound,
  };
}
