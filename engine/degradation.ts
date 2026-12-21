/**
 * Pure OLS tyre degradation analysis per stint, compound, and team.
 */
import { median } from "./laps";
import { collectLongRunStints, type FuelCorrectionParams } from "./longRun";
import type { DryCompound, SessionBundle } from "./weekendTypes";

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  r2: number;
  n: number;
}

export function linearRegression(
  xs: readonly number[],
  ys: readonly number[],
): LinearRegressionResult | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i]!;
    sumY += ys[i]!;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - meanX;
    const dy = ys[i]! - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx === 0) return null;

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const pred = intercept + slope * xs[i]!;
    const err = ys[i]! - pred;
    sse += err * err;
  }
  const r2 = syy === 0 ? 1 : Math.max(0, 1 - sse / syy);
  return { slope, intercept, r2, n };
}

export interface StintDegradation {
  sessionKey: number;
  sessionType: string;
  driverAbbr: string;
  teamName: string;
  stintNumber: number;
  compound: DryCompound;
  startLap: number;
  endLap: number;
  lapCount: number;
  rawSlopeSecPerLap: number;
  correctedSlopeSecPerLap: number;
  basePaceSec: number;
  correctedMeanSec: number;
  r2: number;
}

export interface CompoundDegradation {
  compound: DryCompound;
  stintCount: number;
  cleanLapCount: number;
  rawSlopeSecPerLap: number;
  correctedSlopeSecPerLap: number;
  minSlopeSecPerLap: number;
  maxSlopeSecPerLap: number;
  basePaceSec: number;
}

export interface TeamCompoundDegradation {
  teamName: string;
  compound: DryCompound;
  stintCount: number;
  cleanLapCount: number;
  correctedSlopeSecPerLap: number;
  correctedMeanSec: number;
}

export interface DegradationAnalysis {
  fuelParams: FuelCorrectionParams;
  fuelPerLapSec: number;
  stints: StintDegradation[];
  byCompound: CompoundDegradation[];
  byTeamCompound: TeamCompoundDegradation[];
}

const COMPOUND_ORDER: readonly DryCompound[] = ["SOFT", "MEDIUM", "HARD"];

export function analyzeDegradation(
  bundles: readonly SessionBundle[],
  options?: { minStintLaps?: number; fuel?: Partial<FuelCorrectionParams>; outlierThreshold?: number },
): DegradationAnalysis {
  const { fuelParams, fuelPerLapSec, stints: longStints } = collectLongRunStints(bundles, options);
  const stints: StintDegradation[] = [];

  for (const s of longStints) {
    const xs = s.points.map((p) => p.lapOffset);
    const rawYs = s.points.map((p) => p.rawSec);
    const corrYs = s.points.map((p) => p.correctedSec);
    const rawReg = linearRegression(xs, rawYs);
    const corrReg = linearRegression(xs, corrYs);
    if (!rawReg || !corrReg) continue;

    stints.push({
      sessionKey: s.sessionKey,
      sessionType: s.sessionType,
      driverAbbr: s.driverAbbr,
      teamName: s.teamName,
      stintNumber: s.stintNumber,
      compound: s.compound,
      startLap: s.startLap,
      endLap: s.endLap,
      lapCount: s.lapCount,
      rawSlopeSecPerLap: rawReg.slope,
      correctedSlopeSecPerLap: corrReg.slope,
      basePaceSec: corrReg.intercept,
      correctedMeanSec: s.correctedMeanSec,
      r2: corrReg.r2,
    });
  }

  const byCompound: CompoundDegradation[] = [];
  for (const compound of COMPOUND_ORDER) {
    const group = stints.filter((s) => s.compound === compound);
    if (group.length === 0) continue;
    const rawSlopes = group.map((s) => s.rawSlopeSecPerLap);
    const corrSlopes = group.map((s) => s.correctedSlopeSecPerLap);
    const basePaces = group.map((s) => s.basePaceSec);
    byCompound.push({
      compound,
      stintCount: group.length,
      cleanLapCount: group.reduce((acc, s) => acc + s.lapCount, 0),
      rawSlopeSecPerLap: median(rawSlopes)!,
      correctedSlopeSecPerLap: median(corrSlopes)!,
      minSlopeSecPerLap: Math.min(...corrSlopes),
      maxSlopeSecPerLap: Math.max(...corrSlopes),
      basePaceSec: median(basePaces)!,
    });
  }

  const teamMap = new Map<string, StintDegradation[]>();
  for (const s of stints) {
    const k = `${s.compound}:${s.teamName}`;
    const list = teamMap.get(k) ?? [];
    list.push(s);
    teamMap.set(k, list);
  }

  const byTeamCompound: TeamCompoundDegradation[] = [];
  for (const group of teamMap.values()) {
    const first = group[0]!;
    byTeamCompound.push({
      teamName: first.teamName,
      compound: first.compound,
      stintCount: group.length,
      cleanLapCount: group.reduce((acc, s) => acc + s.lapCount, 0),
      correctedSlopeSecPerLap: median(group.map((s) => s.correctedSlopeSecPerLap))!,
      correctedMeanSec: median(group.map((s) => s.correctedMeanSec))!,
    });
  }
  byTeamCompound.sort(
    (a, b) =>
      COMPOUND_ORDER.indexOf(a.compound) - COMPOUND_ORDER.indexOf(b.compound) ||
      a.correctedSlopeSecPerLap - b.correctedSlopeSecPerLap,
  );

  return {
    fuelParams,
    fuelPerLapSec,
    stints,
    byCompound,
    byTeamCompound,
  };
}
