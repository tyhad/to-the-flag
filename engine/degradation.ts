/**
 * Pure tyre degradation analysis per stint, compound, and team.
 * Uses robust Theil-Sen regression, within-(driver/team, session) paired compound offsets,
 * car-and-session normalization, and empirical shrinkage on small compound samples.
 */
import {
  cleanSessionLaps,
  isDryCompound,
  median,
  theilSenRegression,
  type LinearRegressionResult,
} from "./laps";
import { collectLongRunStints, type FuelCorrectionParams } from "./longRun";
import type { DryCompound, SessionBundle } from "./weekendTypes";

export { theilSenRegression, type LinearRegressionResult };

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
const PRIOR_OFFSET: Record<DryCompound, { pace: number; deg: number }> = {
  SOFT: { pace: -0.45, deg: 0.03 },
  MEDIUM: { pace: 0, deg: 0 },
  HARD: { pace: 0.4, deg: -0.025 },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function analyzeDegradation(
  bundles: readonly SessionBundle[],
  options?: {
    minStintLaps?: number;
    preferredMinStintLaps?: number;
    fuel?: Partial<FuelCorrectionParams>;
    outlierThreshold?: number;
    shrinkPriorStints?: number;
  },
): DegradationAnalysis {
  const { fuelParams, fuelPerLapSec, stints: longStints } = collectLongRunStints(bundles, options);
  const stints: StintDegradation[] = [];

  for (const s of longStints) {
    const xs = s.points.map((p) => p.lapOffset);
    const rawYs = s.points.map((p) => p.rawSec);
    const corrYs = s.points.map((p) => p.correctedSec);
    const rawReg = theilSenRegression(xs, rawYs);
    const corrReg = theilSenRegression(xs, corrYs);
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

  const present = COMPOUND_ORDER.filter((c) => stints.some((s) => s.compound === c));
  const rawSlopeMap = new Map<DryCompound, number>();
  const corrSlopeMap = new Map<DryCompound, number>();
  const basePaceMap = new Map<DryCompound, number>();
  const countMap = new Map<DryCompound, number>();

  for (const compound of present) {
    const group = stints.filter((s) => s.compound === compound);
    countMap.set(compound, group.length);
    rawSlopeMap.set(compound, median(group.map((s) => s.rawSlopeSecPerLap))!);
    corrSlopeMap.set(compound, median(group.map((s) => s.correctedSlopeSecPerLap))!);
    basePaceMap.set(compound, median(group.map((s) => s.basePaceSec))!);
  }

  if (present.length >= 2) {
    // Extract per-(session, team) fastest clean dry lap to normalize car speed differences.
    const sessionTeamFastest = new Map<string, number>();
    const sessionMedianFastest = new Map<number, number>();
    for (const b of bundles) {
      const cleaned = cleanSessionLaps(b, { outlierThreshold: options?.outlierThreshold });
      const teamBests = new Map<string, number>();
      for (const lap of cleaned.laps) {
        if (!isDryCompound(lap.compound)) continue;
        const prev = teamBests.get(lap.teamName);
        if (prev === undefined || lap.lapDuration < prev) {
          teamBests.set(lap.teamName, lap.lapDuration);
        }
      }
      for (const [teamName, best] of teamBests) {
        sessionTeamFastest.set(`${b.session.sessionKey}:${teamName}`, best);
      }
      const medBest = median([...teamBests.values()]);
      if (medBest !== null) {
        sessionMedianFastest.set(b.session.sessionKey, medBest);
      }
    }

    const carDeltaFor = (r: StintDegradation): number => {
      const tf = sessionTeamFastest.get(`${r.sessionKey}:${r.teamName}`);
      const sf = sessionMedianFastest.get(r.sessionKey);
      if (tf === undefined || sf === undefined) return 0;
      return clamp(tf - sf, -2.2, 3.2);
    };

    // Anchor session priority: FP2 -> FP3 -> FP1 -> first bundle with stints.
    const hasStintsIn = (sessionKey: number) => stints.some((r) => r.sessionKey === sessionKey);
    const anchorSession =
      bundles.find((b) => b.session.sessionType === "FP2" && hasStintsIn(b.session.sessionKey)) ??
      bundles.find((b) => b.session.sessionType === "FP3" && hasStintsIn(b.session.sessionKey)) ??
      bundles.find((b) => b.session.sessionType === "FP1" && hasStintsIn(b.session.sessionKey)) ??
      bundles.find((b) => hasStintsIn(b.session.sessionKey));

    const sessTrackLevel = new Map<number, number>();
    for (const b of bundles) {
      const sr = stints.filter((r) => r.sessionKey === b.session.sessionKey);
      if (sr.length === 0) continue;
      sessTrackLevel.set(
        b.session.sessionKey,
        median(sr.map((r) => r.basePaceSec - carDeltaFor(r) - PRIOR_OFFSET[r.compound].pace))!,
      );
    }
    const anchorLevel =
      (anchorSession ? sessTrackLevel.get(anchorSession.session.sessionKey) : undefined) ??
      median(stints.map((r) => r.basePaceSec - PRIOR_OFFSET[r.compound].pace))!;

    const normByComp = new Map<DryCompound, number>();
    for (const c of present) {
      const vals = stints
        .filter((r) => r.compound === c)
        .map((r) => {
          const sessLvl = sessTrackLevel.get(r.sessionKey) ?? anchorLevel;
          return r.basePaceSec - carDeltaFor(r) - (sessLvl - anchorLevel);
        });
      normByComp.set(c, median(vals)!);
    }

    // Build paired compound delta observations: same (driver, session) > same (team, session) > normalized bridge.
    interface DeltaPair {
      a: DryCompound;
      b: DryCompound;
      delta: number;
      w: number;
    }
    const pairs: DeltaPair[] = [];

    const byDrvSess = new Map<string, Partial<Record<DryCompound, number[]>>>();
    const byTeamSess = new Map<string, Partial<Record<DryCompound, number[]>>>();
    for (const r of stints) {
      const dk = `${r.sessionKey}:${r.driverAbbr}`;
      const dm = byDrvSess.get(dk) ?? {};
      const dList = dm[r.compound] ?? [];
      dList.push(r.basePaceSec);
      dm[r.compound] = dList;
      byDrvSess.set(dk, dm);

      const tk = `${r.sessionKey}:${r.teamName}`;
      const tm = byTeamSess.get(tk) ?? {};
      const tList = tm[r.compound] ?? [];
      tList.push(r.basePaceSec);
      tm[r.compound] = tList;
      byTeamSess.set(tk, tm);
    }

    for (const dm of byDrvSess.values()) {
      const cs = COMPOUND_ORDER.filter((c) => (dm[c]?.length ?? 0) > 0);
      for (let i = 0; i < cs.length; i++) {
        for (let j = i + 1; j < cs.length; j++) {
          const ca = cs[i]!;
          const cb = cs[j]!;
          pairs.push({ a: ca, b: cb, delta: median(dm[ca]!)! - median(dm[cb]!)!, w: 2.0 });
        }
      }
    }
    for (const tm of byTeamSess.values()) {
      const cs = COMPOUND_ORDER.filter((c) => (tm[c]?.length ?? 0) > 0);
      for (let i = 0; i < cs.length; i++) {
        for (let j = i + 1; j < cs.length; j++) {
          const ca = cs[i]!;
          const cb = cs[j]!;
          pairs.push({ a: ca, b: cb, delta: median(tm[ca]!)! - median(tm[cb]!)!, w: 1.0 });
        }
      }
    }
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const ca = present[i]!;
        const cb = present[j]!;
        pairs.push({ a: ca, b: cb, delta: normByComp.get(ca)! - normByComp.get(cb)!, w: 0.75 });
      }
    }

    // Solve relative compound offsets via 5 iterations of Huber-reweighted least squares.
    const anchorComp: DryCompound = present.includes("MEDIUM") ? "MEDIUM" : present[0]!;
    const offset: Record<DryCompound, number> = {
      SOFT: PRIOR_OFFSET.SOFT.pace,
      MEDIUM: 0,
      HARD: PRIOR_OFFSET.HARD.pace,
    };
    const free = present.filter((c) => c !== anchorComp);

    for (let iter = 0; iter < 5; iter++) {
      if (free.length === 1) {
        const f = free[0]!;
        let num = 0;
        let den = 0;
        for (const p of pairs) {
          const d =
            p.a === f && p.b === anchorComp
              ? p.delta
              : p.b === f && p.a === anchorComp
                ? -p.delta
                : null;
          if (d === null) continue;
          const resid = Math.abs(d - (offset[f] - offset[anchorComp]));
          const hw = resid > 1.2 ? p.w * (1.2 / resid) : p.w;
          num += hw * d;
          den += hw;
        }
        if (den > 0) {
          offset[anchorComp] = 0;
          offset[f] = num / den;
        }
      } else if (free.length === 2) {
        const f0 = free[0]!;
        const f1 = free[1]!;
        let a00 = 1e-6;
        let a01 = 0;
        let a11 = 1e-6;
        let b0 = 0;
        let b1 = 0;
        for (const p of pairs) {
          const pred = offset[p.a] - offset[p.b];
          const resid = Math.abs(p.delta - pred);
          const hw = resid > 1.2 ? p.w * (1.2 / resid) : p.w;
          const c0 = (p.a === f0 ? 1 : 0) - (p.b === f0 ? 1 : 0);
          const c1 = (p.a === f1 ? 1 : 0) - (p.b === f1 ? 1 : 0);
          a00 += hw * c0 * c0;
          a01 += hw * c0 * c1;
          a11 += hw * c1 * c1;
          b0 += hw * c0 * p.delta;
          b1 += hw * c1 * p.delta;
        }
        const det = a00 * a11 - a01 * a01;
        if (det > 1e-9) {
          offset[f0] = (a11 * b0 - a01 * b1) / det;
          offset[f1] = (a00 * b1 - a01 * b0) / det;
          offset[anchorComp] = 0;
        }
      }
    }

    const medShift = present.includes("MEDIUM")
      ? offset.MEDIUM
      : offset[anchorComp] - PRIOR_OFFSET[anchorComp].pace;
    for (const c of present) {
      basePaceMap.set(c, anchorLevel + (offset[c] - medShift));
    }

    // Empirical shrinkage w = n / (n + shrinkK) on small compound samples toward relative offsets.
    const shrinkK = options?.shrinkPriorStints ?? 2;
    if (shrinkK > 0) {
      const medBase =
        basePaceMap.get("MEDIUM") ?? basePaceMap.get(present[0]!)! - PRIOR_OFFSET[present[0]!].pace;
      const medCorrDeg =
        corrSlopeMap.get("MEDIUM") ??
        corrSlopeMap.get(present[0]!)! - PRIOR_OFFSET[present[0]!].deg;
      const medRawDeg =
        rawSlopeMap.get("MEDIUM") ?? rawSlopeMap.get(present[0]!)! - PRIOR_OFFSET[present[0]!].deg;

      for (const c of present) {
        const n = countMap.get(c)!;
        const w = n / (n + shrinkK);
        basePaceMap.set(c, medBase + w * (basePaceMap.get(c)! - medBase) + (1 - w) * PRIOR_OFFSET[c].pace);
        corrSlopeMap.set(
          c,
          medCorrDeg + w * (corrSlopeMap.get(c)! - medCorrDeg) + (1 - w) * PRIOR_OFFSET[c].deg,
        );
        rawSlopeMap.set(
          c,
          medRawDeg + w * (rawSlopeMap.get(c)! - medRawDeg) + (1 - w) * PRIOR_OFFSET[c].deg,
        );
      }
    }
  }

  const byCompound: CompoundDegradation[] = [];
  for (const compound of present) {
    const group = stints.filter((s) => s.compound === compound);
    const corrSlopes = group.map((s) => s.correctedSlopeSecPerLap);
    byCompound.push({
      compound,
      stintCount: group.length,
      cleanLapCount: group.reduce((acc, s) => acc + s.lapCount, 0),
      rawSlopeSecPerLap: rawSlopeMap.get(compound)!,
      correctedSlopeSecPerLap: corrSlopeMap.get(compound)!,
      minSlopeSecPerLap: Math.min(...corrSlopes),
      maxSlopeSecPerLap: Math.max(...corrSlopes),
      basePaceSec: basePaceMap.get(compound)!,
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
