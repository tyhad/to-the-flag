/**
 * Pure FP long-run pace analysis with per-circuit fuel correction.
 *
 * Fuel correction formula (2026+ energy-limited regulations ~70 kg race load):
 *   fuelPerLapSec = fuelEffectSecPerKg * (raceFuelKg / raceLaps)
 *
 * Default values are parameterized and calibrated against 2026 data in `docs/STRATEGY.md`.
 */
import { cleanSessionLaps, isDryCompound, mean, median, theilSenRegression, type CleanLap } from "./laps";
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

/** FIA 2026 minimum car + driver mass without fuel (kg). */
export const DEFAULT_DRY_CAR_MASS_KG = 768;

export interface RaceFuelLapPoint {
  lap: number;
  fuelRemainingKg: number;
  carMassKg: number;
  cumTimeDeltaSec: number;
}

export interface RaceFuelProfile {
  isEstimate: true;
  label: "Model estimate";
  sessionType: string;
  dryCarMassKg: number;
  gpRaceLaps: number;
  sessionLaps: number;
  raceFuelKg: number;
  startFuelKg: number;
  startMassKg: number;
  endMassKg: number;
  burnKgPerLap: number;
  fuelEffectSecPerKg: number;
  fuelPerLapSec: number;
  totalTimeGainSec: number;
  laps: RaceFuelLapPoint[];
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Builds a pure per-lap estimated fuel-burn and car-weight decay profile.
 * For Sprint sessions, scales starting fuel using the GP circuit's burn rate per lap.
 */
export function buildRaceFuelProfile(opts: {
  sessionType: string;
  totalLaps: number;
  gpRaceLaps?: number | null;
  fuelEffectSecPerKg?: number;
  raceFuelKg?: number;
  dryCarMassKg?: number;
}): RaceFuelProfile {
  const dryCarMassKg = opts.dryCarMassKg ?? DEFAULT_DRY_CAR_MASS_KG;
  const fuelEffectSecPerKg = opts.fuelEffectSecPerKg ?? DEFAULT_FUEL_PARAMS.fuelEffectSecPerKg;
  const raceFuelKg = opts.raceFuelKg ?? DEFAULT_FUEL_PARAMS.raceFuelKg;
  const sessionLaps = Math.max(0, Math.floor(opts.totalLaps));
  const isSprint = opts.sessionType.trim().toLowerCase() === "sprint";

  const gpRaceLaps = isSprint
    ? opts.gpRaceLaps && opts.gpRaceLaps > 0
      ? Math.floor(opts.gpRaceLaps)
      : DEFAULT_FUEL_PARAMS.raceLaps
    : sessionLaps > 0
      ? sessionLaps
      : opts.gpRaceLaps && opts.gpRaceLaps > 0
        ? Math.floor(opts.gpRaceLaps)
        : DEFAULT_FUEL_PARAMS.raceLaps;

  const burnKgPerLapRaw = raceFuelKg / Math.max(1, gpRaceLaps);
  const startFuelKgRaw = isSprint
    ? Math.min(raceFuelKg, burnKgPerLapRaw * sessionLaps)
    : sessionLaps > 0
      ? raceFuelKg
      : 0;
  const fuelPerLapSecRaw = fuelEffectSecPerKg * burnKgPerLapRaw;

  const laps: RaceFuelLapPoint[] = [];
  for (let lap = 1; lap <= sessionLaps; lap++) {
    const fuelRemainingKg = roundTo(Math.max(0, startFuelKgRaw - (lap - 1) * burnKgPerLapRaw), 1);
    const carMassKg = roundTo(dryCarMassKg + fuelRemainingKg, 1);
    const cumTimeDeltaSec = roundTo(-((lap - 1) * fuelPerLapSecRaw), 3);
    laps.push({
      lap,
      fuelRemainingKg,
      carMassKg,
      cumTimeDeltaSec,
    });
  }

  return {
    isEstimate: true,
    label: "Model estimate",
    sessionType: opts.sessionType,
    dryCarMassKg: roundTo(dryCarMassKg, 1),
    gpRaceLaps,
    sessionLaps,
    raceFuelKg: roundTo(raceFuelKg, 1),
    startFuelKg: roundTo(startFuelKgRaw, 1),
    startMassKg: roundTo(dryCarMassKg + startFuelKgRaw, 1),
    endMassKg: roundTo(dryCarMassKg, 1),
    burnKgPerLap: roundTo(burnKgPerLapRaw, 2),
    fuelEffectSecPerKg,
    fuelPerLapSec: roundTo(fuelPerLapSecRaw, 4),
    totalTimeGainSec: roundTo(fuelPerLapSecRaw * Math.max(0, sessionLaps - 1), 2),
    laps,
  };
}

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

const COMPOUND_ORDER: readonly DryCompound[] = ["SOFT", "MEDIUM", "HARD"];
const MIN_CONTINUITY_DENSITY = 0.78;
const MAX_LAP_GAP = 2;
const MIN_FP_RAW_SLOPE_SEC = -0.15;

export function collectLongRunStints(
  bundles: readonly SessionBundle[],
  options?: {
    minStintLaps?: number;
    preferredMinStintLaps?: number;
    fuel?: Partial<FuelCorrectionParams>;
    outlierThreshold?: number;
  },
): { fuelParams: FuelCorrectionParams; fuelPerLapSec: number; stints: LongRunStint[] } {
  const minFallbackLaps = options?.minStintLaps ?? 5;
  const preferredMinLaps = options?.preferredMinStintLaps ?? Math.max(7, minFallbackLaps);
  const fuelParams = resolveFuelParams(options?.fuel);
  const fuelPerLapSec = fuelCorrectionPerLap(fuelParams);
  const allStints: LongRunStint[] = [];

  for (const bundle of bundles) {
    const isRaceOrSprint =
      bundle.session.sessionType === "Race" || bundle.session.sessionType === "Sprint";
    const cleaned = cleanSessionLaps(bundle, { outlierThreshold: options?.outlierThreshold });

    const drvFastest = new Map<number, number>();
    const grouped = new Map<string, CleanLap[]>();
    for (const lap of cleaned.laps) {
      if (!isDryCompound(lap.compound)) continue;
      if (isRaceOrSprint && lap.lapNumber === 1) continue;
      const prevFast = drvFastest.get(lap.driverNumber);
      if (prevFast === undefined || lap.lapDuration < prevFast) {
        drvFastest.set(lap.driverNumber, lap.lapDuration);
      }
      const key = `${lap.driverNumber}:${lap.stintNumber}`;
      const list = grouped.get(key) ?? [];
      list.push(lap);
      grouped.set(key, list);
    }

    const sessionStints: LongRunStint[] = [];
    for (const group of grouped.values()) {
      group.sort((a, b) => a.lapNumber - b.lapNumber);

      // Split into contiguous sub-runs whenever there is a > 2 lap gap (removes push-cool-push sequences).
      const subRuns: CleanLap[][] = [];
      let cur: CleanLap[] = [];
      for (const lap of group) {
        if (cur.length > 0 && lap.lapNumber - cur[cur.length - 1]!.lapNumber > MAX_LAP_GAP) {
          subRuns.push(cur);
          cur = [];
        }
        cur.push(lap);
      }
      if (cur.length > 0) subRuns.push(cur);

      for (const sub of subRuns) {
        if (sub.length < minFallbackLaps) continue;
        const med0 = median(sub.map((l) => l.lapDuration))!;

        // Trim within-run traffic spikes and stray pre-run push laps.
        let trimmed: CleanLap[];
        if (isRaceOrSprint) {
          const band = sub.filter(
            (l) => l.lapDuration >= med0 * 0.965 && l.lapDuration <= med0 * 1.04,
          );
          if (band.length < minFallbackLaps) continue;
          const baseLap = band[0]!.lapNumber;
          const reg0 = theilSenRegression(
            band.map((l) => l.lapNumber - baseLap),
            band.map((l) => l.lapDuration),
          );
          if (!reg0) continue;
          const residTol = Math.max(1.1, med0 * 0.02);
          trimmed = band.filter(
            (l) =>
              Math.abs(l.lapDuration - (reg0.intercept + reg0.slope * (l.lapNumber - baseLap))) <=
              residTol,
          );
        } else {
          trimmed = sub.filter(
            (l) => l.lapDuration >= med0 * 0.975 && l.lapDuration <= med0 * 1.03,
          );
        }
        if (trimmed.length < minFallbackLaps) continue;

        const first = trimmed[0]!;
        const last = trimmed[trimmed.length - 1]!;
        const span = last.lapNumber - first.lapNumber + 1;
        if (trimmed.length / span < MIN_CONTINUITY_DENSITY) continue;

        const points: LongRunPoint[] = trimmed.map((lap) => {
          const lapOffset = lap.lapNumber - first.lapNumber;
          return {
            lapOffset,
            lapNumber: lap.lapNumber,
            rawSec: lap.lapDuration,
            correctedSec: lap.lapDuration + lapOffset * fuelPerLapSec,
          };
        });

        const xs = points.map((p) => p.lapOffset);
        const rawVals = points.map((p) => p.rawSec);
        const corrVals = points.map((p) => p.correctedSec);

        // Reject green-track acclimatization / drying-track build-up runs in practice sessions.
        if (!isRaceOrSprint) {
          const rawReg = theilSenRegression(xs, rawVals);
          if (rawReg && rawReg.slope < MIN_FP_RAW_SLOPE_SEC) continue;
        }

        const compound = first.compound as DryCompound;
        sessionStints.push({
          sessionKey: bundle.session.sessionKey,
          sessionType: bundle.session.sessionType,
          driverNumber: first.driverNumber,
          driverAbbr: first.driverAbbr,
          teamName: first.teamName,
          stintNumber: first.stintNumber,
          compound,
          startLap: first.lapNumber,
          endLap: last.lapNumber,
          lapCount: trimmed.length,
          tyreAgeAtStart: first.tyreAgeAtStart,
          rawMeanSec: mean(rawVals)!,
          rawMedianSec: median(rawVals)!,
          correctedMeanSec: mean(corrVals)!,
          correctedMedianSec: median(corrVals)!,
          points,
        });
      }
    }

    // Conditional low-fuel short-run filter when the practice session has clear bimodal race-sim runs.
    if (!isRaceOrSprint) {
      const longGaps = sessionStints
        .filter((s) => s.lapCount >= preferredMinLaps)
        .map((s) => s.correctedMeanSec - (drvFastest.get(s.driverNumber) ?? s.rawMedianSec))
        .filter((g) => g > 1.2);
      const hasBimodal = longGaps.length >= 3;
      for (const s of sessionStints) {
        const drvFast = drvFastest.get(s.driverNumber) ?? s.rawMedianSec;
        if (hasBimodal && s.lapCount < preferredMinLaps && s.correctedMeanSec - drvFast < 1.5) {
          continue;
        }
        allStints.push(s);
      }
    } else {
      allStints.push(...sessionStints);
    }
  }

  // Tiered stint-length selection per compound: prefer >= 7 clean laps when >= 2 stints exist, else fall back to >= 5.
  if (preferredMinLaps <= minFallbackLaps) {
    return { fuelParams, fuelPerLapSec, stints: allStints };
  }

  const stints: LongRunStint[] = [];
  for (const compound of COMPOUND_ORDER) {
    const group = allStints.filter((s) => s.compound === compound);
    const tier1 = group.filter((s) => s.lapCount >= preferredMinLaps);
    const hasStrongLong = tier1.length >= 2 || tier1.some((s) => s.lapCount >= preferredMinLaps + 1);
    stints.push(...(hasStrongLong ? tier1 : group));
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
