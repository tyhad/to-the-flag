/**
 * Pure Race & Sprint analysis engine for OpenF1 session bundles.
 * No I/O, no DOM, no `new Date(`.
 */
import { linearRegression } from "./degradation";
import { mean, median, parseIsoUtcMs } from "./laps";
import { buildRaceFuelProfile, type RaceFuelProfile } from "./longRun";
import { estimateCircuitPitLoss, type PitLossEstimate } from "./pitLoss";
import type {
  SessionBundle,
  SessionGridRow,
  SessionLap,
  SessionMeta,
  SessionRaceControl,
  SessionStint,
} from "./weekendTypes";

export type RaceNeutralizationType = "SC" | "VSC" | "RED";
export type RaceGridSource = "starting_grid" | "qualifying_order" | "none";
export type RaceDriverStatus = "FIN" | "DNF" | "DNS" | "DSQ";

export interface RaceNeutralizationSpan {
  type: RaceNeutralizationType;
  startLap: number;
  endLap: number;
}

export interface AnalyzeRaceOptions {
  startingGrid?: readonly SessionGridRow[];
  gridSource?: RaceGridSource;
  gpRaceLaps?: number | null;
}

export interface RaceDriverLapPoint {
  lap: number;
  position: number | null;
  lapDurationSec: number | null;
  gapToLeaderSec: number | null;
  intervalToAheadSec: number | null;
  compound: string;
  stintNumber: number | null;
  isPitIn: boolean;
  isPitOut: boolean;
  neutralization: RaceNeutralizationType | null;
  isCleanRacingLap: boolean;
}

export interface RaceDriverStint {
  stintNumber: number;
  compound: string;
  lapStart: number;
  lapEnd: number;
  laps: number;
  tyreAgeAtStart: number;
  cleanLapCount: number;
  cleanStartLap: number | null;
  cleanEndLap: number | null;
  avgLapSec: number | null;
  slopeSecPerLap: number | null;
  interceptSec: number | null;
}

export interface RaceStintRegressionStats {
  cleanLaps: number[];
  cleanLapCount: number;
  cleanStartLap: number | null;
  cleanEndLap: number | null;
  avgLapSec: number | null;
  slopeSecPerLap: number | null;
  interceptSec: number | null;
}

/**
 * Computes clean-lap average and OLS linear regression for a single driver stint.
 * Filters single-lap spin/incident outliers (>107% of stint clean median) on the full stint
 * so the eligible clean-lap set stays stable when adjusting the [startLap, endLap] range.
 */
export function computeRaceStintRegression(
  laps: readonly RaceDriverLapPoint[],
  stintNumber: number,
  range?: { startLap?: number; endLap?: number },
): RaceStintRegressionStats {
  const baseClean = laps
    .filter(
      (l) =>
        l.stintNumber === stintNumber &&
        l.lap >= 1 &&
        l.isCleanRacingLap &&
        l.lapDurationSec !== null &&
        Number.isFinite(l.lapDurationSec),
    )
    .sort((a, b) => a.lap - b.lap);

  if (baseClean.length === 0) {
    return {
      cleanLaps: [],
      cleanLapCount: 0,
      cleanStartLap: null,
      cleanEndLap: null,
      avgLapSec: null,
      slopeSecPerLap: null,
      interceptSec: null,
    };
  }

  let stableClean = baseClean;
  if (baseClean.length >= 3) {
    const stintMed = median(baseClean.map((l) => l.lapDurationSec!));
    if (stintMed !== null && stintMed > 0) {
      stableClean = baseClean.filter((l) => l.lapDurationSec! <= stintMed * 1.07);
    }
  }

  const startBound = range?.startLap ?? -Infinity;
  const endBound = range?.endLap ?? Infinity;
  const filtered = stableClean.filter((l) => l.lap >= startBound && l.lap <= endBound);

  if (filtered.length === 0) {
    return {
      cleanLaps: stableClean.map((l) => l.lap),
      cleanLapCount: 0,
      cleanStartLap: null,
      cleanEndLap: null,
      avgLapSec: null,
      slopeSecPerLap: null,
      interceptSec: null,
    };
  }

  const cleanStartLap = filtered[0]!.lap;
  const cleanEndLap = filtered[filtered.length - 1]!.lap;
  const ys = filtered.map((l) => l.lapDurationSec!);
  const avgLapSec = mean(ys);

  let slopeSecPerLap: number | null = null;
  let interceptSec: number | null = null;
  if (filtered.length >= 2) {
    const xs = filtered.map((l) => l.lap - cleanStartLap);
    const reg = linearRegression(xs, ys);
    if (reg) {
      slopeSecPerLap = reg.slope;
      interceptSec = reg.intercept;
    }
  }

  return {
    cleanLaps: stableClean.map((l) => l.lap),
    cleanLapCount: filtered.length,
    cleanStartLap,
    cleanEndLap,
    avgLapSec,
    slopeSecPerLap,
    interceptSec,
  };
}

export interface RaceDriverPit {
  stopNumber: number;
  lapNumber: number;
  laneDurationSec: number | null;
  stopDurationSec: number | null;
  compoundBefore: string;
  compoundAfter: string | null;
  neutralization: RaceNeutralizationType | null;
}

export interface RaceDriverFastestLap {
  lapNumber: number;
  lapDurationSec: number;
  compound: string;
  s1: number | null;
  s2: number | null;
  s3: number | null;
  gapToSessionFastestSec: number;
}

export interface RaceFastestLap {
  driverNumber: number;
  driverAbbr: string;
  teamName: string;
  lapNumber: number;
  lapDurationSec: number;
  compound: string;
  s1: number | null;
  s2: number | null;
  s3: number | null;
}

export interface RaceFastestPitStop {
  driverNumber: number;
  driverAbbr: string;
  teamName: string;
  lapNumber: number;
  stopDurationSec: number;
  laneDurationSec: number | null;
}

export interface RaceStrategySummary {
  actualPitLoss: PitLossEstimate;
  fastestPitStop: RaceFastestPitStop | null;
  stopCountDistribution: { stops: number; count: number }[];
  commonCompoundSequences: { sequence: string[]; count: number }[];
}

export interface RaceDriverSummary {
  driverNumber: number;
  driverAbbr: string;
  fullName: string;
  teamName: string;
  position: number | null;
  gridPosition: number | null;
  gridDelta: number | null;
  status: RaceDriverStatus;
  lapsCompleted: number;
  points: number | null;
  durationSec: number | null;
  gapToLeader: string | null;
  pitCount: number;
  fastestLap: RaceDriverFastestLap | null;
  isSessionFastestLap: boolean;
  stints: RaceDriverStint[];
  pits: RaceDriverPit[];
  laps: RaceDriverLapPoint[];
}

export interface RaceAnalysis {
  session: SessionMeta;
  totalLaps: number;
  gridSource: RaceGridSource;
  isPreliminary: boolean;
  neutralizations: RaceNeutralizationSpan[];
  sessionFastestLap: RaceFastestLap | null;
  sessionMedianLapSec: number | null;
  fuelProfile: RaceFuelProfile;
  strategySummary: RaceStrategySummary;
  drivers: RaceDriverSummary[];
}

const NEUT_PRIORITY: Record<RaceNeutralizationType, number> = {
  VSC: 1,
  SC: 2,
  RED: 3,
};

function setLapNeutralization(
  map: Map<number, RaceNeutralizationType>,
  lap: number,
  type: RaceNeutralizationType,
  maxLap: number,
): void {
  if (!Number.isInteger(lap) || lap < 1 || lap > maxLap) return;
  const existing = map.get(lap);
  if (!existing || NEUT_PRIORITY[type] > NEUT_PRIORITY[existing]) {
    map.set(lap, type);
  }
}

function fillLapRange(
  map: Map<number, RaceNeutralizationType>,
  start: number,
  end: number,
  type: RaceNeutralizationType,
  maxLap: number,
): void {
  const lo = Math.max(1, Math.floor(start));
  const hi = Math.min(maxLap, Math.floor(end));
  for (let l = lo; l <= hi; l++) {
    setLapNeutralization(map, l, type, maxLap);
  }
}

/**
 * Extract contiguous SC / VSC / Red Flag lap spans from race control messages.
 * Detects VSC before SC so "VIRTUAL SAFETY CAR" is never misclassified as SC.
 */
export function extractRaceNeutralizations(
  raceControl: readonly SessionRaceControl[],
  maxLap: number,
): RaceNeutralizationSpan[] {
  if (maxLap < 1 || raceControl.length === 0) return [];

  const ordered = raceControl
    .map((rc, index) => ({
      rc,
      index,
      ms: parseIsoUtcMs(rc.date),
    }))
    .sort((a, b) => {
      if (a.ms !== null && b.ms !== null && a.ms !== b.ms) return a.ms - b.ms;
      const lapA = a.rc.lapNumber ?? Number.MAX_SAFE_INTEGER;
      const lapB = b.rc.lapNumber ?? Number.MAX_SAFE_INTEGER;
      if (lapA !== lapB) return lapA - lapB;
      return a.index - b.index;
    });

  const lapType = new Map<number, RaceNeutralizationType>();
  let active: { type: RaceNeutralizationType; startLap: number } | null = null;
  let lastSeenLap = 1;

  for (const { rc } of ordered) {
    const lap = rc.lapNumber !== null && rc.lapNumber >= 1 ? Math.min(maxLap, rc.lapNumber) : null;
    if (lap !== null) lastSeenLap = Math.max(lastSeenLap, lap);
    const eventLap = lap ?? lastSeenLap;

    const cat = (rc.category ?? "").trim().toUpperCase();
    const flag = (rc.flag ?? "").trim().toUpperCase();
    const msg = (rc.message ?? "").toUpperCase();

    // Ignore steward/incident references (e.g. "RED FLAG INFRINGEMENT") and "CHEQUERED" containing "RED".
    const isStewardNote =
      /INFRINGEMENT|INVESTIGAT|NOTED|STEWARDS|PENALTY|INCIDENT|DECISION|NO FURTHER|REPRIMAND|DELETED/.test(msg);

    const isVsc =
      !isStewardNote &&
      (msg.includes("VIRTUAL SAFETY CAR") || /\bVSC\b/.test(msg));
    const isRed =
      flag === "RED" ||
      (!isStewardNote && /\bRED FLAG\b/.test(msg));
    const isSc =
      !isVsc &&
      !isStewardNote &&
      (cat === "SAFETYCAR" || /\bSAFETY CAR\b/.test(msg));

    const isRedStart = isRed && !msg.includes("ENDED") && !msg.includes("WITHDRAWN");
    const isVscStart = isVsc && (msg.includes("DEPLOYED") || msg.includes("ACTIVATED"));
    const isScStart = isSc && msg.includes("DEPLOYED");

    const isInclusiveEnd =
      (isVsc && msg.includes("ENDING")) ||
      (isSc && (msg.includes("IN THIS LAP") || msg.includes("ENDING")));
    const isExclusiveEnd =
      flag === "GREEN" ||
      msg.includes("GREEN LIGHT") ||
      msg.includes("TRACK CLEAR") ||
      msg.includes("RACE RESUMED") ||
      msg.includes("SESSION STARTED") ||
      msg.includes("RESTART");

    if (isRedStart) {
      if (active) {
        fillLapRange(lapType, active.startLap, Math.max(active.startLap, eventLap), active.type, maxLap);
      }
      active = { type: "RED", startLap: eventLap };
      setLapNeutralization(lapType, eventLap, "RED", maxLap);
      continue;
    }

    if (isVscStart) {
      if (active && active.type !== "RED") {
        fillLapRange(lapType, active.startLap, Math.max(active.startLap, eventLap), active.type, maxLap);
        active = { type: "VSC", startLap: eventLap };
      } else if (!active) {
        active = { type: "VSC", startLap: eventLap };
      }
      setLapNeutralization(lapType, eventLap, "VSC", maxLap);
      continue;
    }

    if (isScStart) {
      if (active && active.type === "VSC") {
        fillLapRange(lapType, active.startLap, Math.max(active.startLap, eventLap), active.type, maxLap);
        active = { type: "SC", startLap: eventLap };
      } else if (!active) {
        active = { type: "SC", startLap: eventLap };
      }
      setLapNeutralization(lapType, eventLap, "SC", maxLap);
      continue;
    }

    if (isInclusiveEnd && active) {
      if ((isVsc && active.type === "VSC") || (isSc && active.type === "SC")) {
        fillLapRange(lapType, active.startLap, Math.max(active.startLap, eventLap), active.type, maxLap);
        active = null;
        continue;
      }
    }

    if (isExclusiveEnd && active) {
      const endLap = eventLap > active.startLap ? eventLap - 1 : active.startLap;
      fillLapRange(lapType, active.startLap, endLap, active.type, maxLap);
      active = null;
      continue;
    }

    // Standalone lap-tagged SC/VSC/RED message without explicit deploy/end keywords.
    if (lap !== null) {
      if (isRed) setLapNeutralization(lapType, lap, "RED", maxLap);
      else if (isSc) setLapNeutralization(lapType, lap, "SC", maxLap);
      else if (isVsc) setLapNeutralization(lapType, lap, "VSC", maxLap);
    }
  }

  if (active) {
    fillLapRange(lapType, active.startLap, maxLap, active.type, maxLap);
  }

  const spans: RaceNeutralizationSpan[] = [];
  for (let l = 1; l <= maxLap; l++) {
    const t = lapType.get(l);
    if (!t) continue;
    const prev = spans[spans.length - 1];
    if (prev && prev.type === t && prev.endLap === l - 1) {
      prev.endLap = l;
    } else {
      spans.push({ type: t, startLap: l, endLap: l });
    }
  }
  return spans;
}

function buildNeutralizationMap(spans: readonly RaceNeutralizationSpan[]): Map<number, RaceNeutralizationType> {
  const map = new Map<number, RaceNeutralizationType>();
  for (const s of spans) {
    for (let l = s.startLap; l <= s.endLap; l++) {
      map.set(l, s.type);
    }
  }
  return map;
}

function computeMinPlausibleLapSec(laps: readonly SessionLap[]): number {
  const plausible: number[] = [];
  for (const lap of laps) {
    if (
      !lap.isPitOutLap &&
      lap.lapDuration !== null &&
      Number.isFinite(lap.lapDuration) &&
      lap.lapDuration >= 45
    ) {
      plausible.push(lap.lapDuration);
    }
  }
  if (plausible.length < 4) return 0;
  plausible.sort((a, b) => a - b);
  const q25 = plausible[Math.floor(plausible.length * 0.25)]!;
  return q25 * 0.78;
}

function findStintForLap(stints: readonly SessionStint[], lapNumber: number): SessionStint | null {
  for (const st of stints) {
    if (lapNumber >= st.lapStart && lapNumber <= st.lapEnd) return st;
  }
  return null;
}

export function analyzeRaceSession(
  bundle: SessionBundle,
  options?: AnalyzeRaceOptions,
): RaceAnalysis {
  const effectiveGrid: readonly SessionGridRow[] =
    options?.startingGrid && options.startingGrid.length > 0
      ? options.startingGrid
      : bundle.startingGrid;
  const gridSource: RaceGridSource =
    effectiveGrid.length > 0
      ? options?.gridSource ?? "starting_grid"
      : "none";

  const gridPosByDrv = new Map<number, number>();
  for (const g of effectiveGrid) {
    if (Number.isInteger(g.position) && g.position > 0) {
      gridPosByDrv.set(g.driverNumber, g.position);
    }
  }

  const maxLapFromLaps = bundle.laps.reduce((m, l) => (l.lapNumber > m ? l.lapNumber : m), 0);
  const maxLapFromResults = bundle.results.reduce(
    (m, r) => ((r.numberOfLaps ?? 0) > m ? (r.numberOfLaps ?? 0) : m),
    0,
  );
  const totalLaps = Math.max(maxLapFromLaps, maxLapFromResults);

  const neutralizations = extractRaceNeutralizations(bundle.raceControl, totalLaps);
  const neutByLap = buildNeutralizationMap(neutralizations);

  const minPlausible = computeMinPlausibleLapSec(bundle.laps);

  // Median non-pit-out racing lap (> Lap 1) for clean-lap filtering on charts.
  const racingSamples: number[] = [];
  for (const lap of bundle.laps) {
    if (
      lap.lapNumber > 1 &&
      !lap.isPitOutLap &&
      lap.lapDuration !== null &&
      Number.isFinite(lap.lapDuration) &&
      lap.lapDuration >= minPlausible &&
      lap.lapDuration > 0 &&
      !neutByLap.has(lap.lapNumber)
    ) {
      racingSamples.push(lap.lapDuration);
    }
  }
  const sessionMedianLapSec = median(racingSamples);

  const driverMap = new Map(bundle.drivers.map((d) => [d.driverNumber, d]));
  const resultMap = new Map(bundle.results.map((r) => [r.driverNumber, r]));

  const driverNums = new Set<number>([
    ...bundle.drivers.map((d) => d.driverNumber),
    ...bundle.results.map((r) => r.driverNumber),
    ...bundle.laps.map((l) => l.driverNumber),
  ]);

  // Index laps, stints, and pits per driver.
  const lapByDrv = new Map<number, Map<number, SessionLap>>();
  let timedLapCount = 0;
  for (const lap of bundle.laps) {
    if (parseIsoUtcMs(lap.dateStart) !== null) timedLapCount++;
    let map = lapByDrv.get(lap.driverNumber);
    if (!map) {
      map = new Map();
      lapByDrv.set(lap.driverNumber, map);
    }
    map.set(lap.lapNumber, lap);
  }
  const useUtcClock = timedLapCount > 0 && timedLapCount * 2 >= bundle.laps.length;

  const stintsByDrv = new Map<number, SessionStint[]>();
  for (const st of bundle.stints) {
    const list = stintsByDrv.get(st.driverNumber) ?? [];
    list.push(st);
    stintsByDrv.set(st.driverNumber, list);
  }
  for (const list of stintsByDrv.values()) {
    list.sort((a, b) => a.stintNumber - b.stintNumber);
  }

  const pitInKeys = new Set<string>();
  const pitsByDrv = new Map<number, typeof bundle.pits>();
  for (const p of bundle.pits) {
    pitInKeys.add(`${p.driverNumber}:${p.lapNumber}`);
    const list = pitsByDrv.get(p.driverNumber) ?? [];
    list.push(p);
    pitsByDrv.set(p.driverNumber, list);
  }
  for (const list of pitsByDrv.values()) {
    list.sort((a, b) => a.lapNumber - b.lapNumber);
  }
  for (const [dn, list] of stintsByDrv) {
    for (let i = 0; i < list.length - 1; i++) {
      pitInKeys.add(`${dn}:${list[i]!.lapEnd}`);
    }
  }

  // Reconstruct finish timestamp (ms) per (driver, lap).
  const finishMsByDrv = new Map<number, Map<number, number>>();
  for (const dn of driverNums) {
    const drvLaps = lapByDrv.get(dn);
    if (!drvLaps) continue;
    const fMap = new Map<number, number>();

    if (useUtcClock) {
      for (const [lapNum, lap] of drvLaps) {
        const nextLap = drvLaps.get(lapNum + 1);
        const nextStartMs = parseIsoUtcMs(nextLap?.dateStart);
        if (nextStartMs !== null) {
          fMap.set(lapNum, nextStartMs);
          continue;
        }
        const curStartMs = parseIsoUtcMs(lap.dateStart);
        if (
          curStartMs !== null &&
          lap.lapDuration !== null &&
          Number.isFinite(lap.lapDuration) &&
          lap.lapDuration > 0
        ) {
          fMap.set(lapNum, curStartMs + lap.lapDuration * 1000);
        }
      }
    } else {
      let cumMs = 0;
      for (let ln = 1; ln <= totalLaps; ln++) {
        const lap = drvLaps.get(ln);
        if (
          !lap ||
          lap.lapDuration === null ||
          !Number.isFinite(lap.lapDuration) ||
          lap.lapDuration <= 0
        ) {
          break;
        }
        cumMs += lap.lapDuration * 1000;
        fMap.set(ln, cumMs);
      }
    }

    finishMsByDrv.set(dn, fMap);
  }

  // Rank drivers on each lap by finishMs -> position, gapToLeaderSec, intervalToAheadSec.
  const trackedByDrvLap = new Map<
    string,
    { position: number; gapToLeaderSec: number; intervalToAheadSec: number }
  >();
  const prevPosByDrv = new Map<number, number>(gridPosByDrv);
  const lastTrackedPosByDrv = new Map<number, number>();

  for (let ln = 1; ln <= totalLaps; ln++) {
    const entries: { dn: number; finishMs: number }[] = [];
    for (const dn of driverNums) {
      const ms = finishMsByDrv.get(dn)?.get(ln);
      if (ms !== undefined && Number.isFinite(ms)) {
        entries.push({ dn, finishMs: ms });
      }
    }
    if (entries.length === 0) continue;

    entries.sort((a, b) => {
      if (a.finishMs !== b.finishMs) return a.finishMs - b.finishMs;
      const prevA = prevPosByDrv.get(a.dn) ?? 999;
      const prevB = prevPosByDrv.get(b.dn) ?? 999;
      if (prevA !== prevB) return prevA - prevB;
      const gridA = gridPosByDrv.get(a.dn) ?? 999;
      const gridB = gridPosByDrv.get(b.dn) ?? 999;
      if (gridA !== gridB) return gridA - gridB;
      return a.dn - b.dn;
    });

    const leaderMs = entries[0]!.finishMs;
    for (let idx = 0; idx < entries.length; idx++) {
      const cur = entries[idx]!;
      const prev = idx > 0 ? entries[idx - 1]! : cur;
      const pos = idx + 1;
      trackedByDrvLap.set(`${cur.dn}:${ln}`, {
        position: pos,
        gapToLeaderSec: Math.max(0, (cur.finishMs - leaderMs) / 1000),
        intervalToAheadSec: idx === 0 ? 0 : Math.max(0, (cur.finishMs - prev.finishMs) / 1000),
      });
      prevPosByDrv.set(cur.dn, pos);
      lastTrackedPosByDrv.set(cur.dn, pos);
    }
  }

  // Fastest lap scan & fastest pit stop scan.
  let sessionFastestLap: RaceFastestLap | null = null;
  let fastestPitStop: RaceFastestPitStop | null = null;

  const rawFastestByDrv = new Map<
    number,
    { lapNumber: number; lapDurationSec: number; compound: string; s1: number | null; s2: number | null; s3: number | null }
  >();

  for (const dn of driverNums) {
    const drv = driverMap.get(dn);
    const drvLaps = lapByDrv.get(dn);
    const drvStints = stintsByDrv.get(dn) ?? [];

    if (drvLaps) {
      let best: {
        lapNumber: number;
        lapDurationSec: number;
        compound: string;
        s1: number | null;
        s2: number | null;
        s3: number | null;
      } | null = null;
      for (const lap of drvLaps.values()) {
        if (
          lap.isPitOutLap ||
          lap.lapDuration === null ||
          !Number.isFinite(lap.lapDuration) ||
          lap.lapDuration <= 0 ||
          lap.lapDuration < minPlausible
        ) {
          continue;
        }
        if (!best || lap.lapDuration < best.lapDurationSec) {
          const st = findStintForLap(drvStints, lap.lapNumber);
          best = {
            lapNumber: lap.lapNumber,
            lapDurationSec: lap.lapDuration,
            compound: (st?.compound ?? "UNKNOWN").toUpperCase(),
            s1: lap.durationSector1,
            s2: lap.durationSector2,
            s3: lap.durationSector3,
          };
        }
      }
      if (best) {
        rawFastestByDrv.set(dn, best);
        if (!sessionFastestLap || best.lapDurationSec < sessionFastestLap.lapDurationSec) {
          sessionFastestLap = {
            driverNumber: dn,
            driverAbbr: drv?.driverAbbr ?? String(dn),
            teamName: drv?.teamName ?? "Unknown",
            ...best,
          };
        }
      }
    }

    const drvPits = pitsByDrv.get(dn) ?? [];
    for (const p of drvPits) {
      if (
        p.stopDuration !== null &&
        Number.isFinite(p.stopDuration) &&
        p.stopDuration >= 1.5 &&
        p.stopDuration <= 15
      ) {
        if (!fastestPitStop || p.stopDuration < fastestPitStop.stopDurationSec) {
          fastestPitStop = {
            driverNumber: dn,
            driverAbbr: drv?.driverAbbr ?? String(dn),
            teamName: drv?.teamName ?? "Unknown",
            lapNumber: p.lapNumber,
            stopDurationSec: p.stopDuration,
            laneDurationSec: p.laneDuration,
          };
        }
      }
    }
  }

  const drivers: RaceDriverSummary[] = [];
  for (const dn of driverNums) {
    const drv = driverMap.get(dn);
    const res = resultMap.get(dn);
    const drvLaps = lapByDrv.get(dn) ?? new Map<number, SessionLap>();
    const drvStints = stintsByDrv.get(dn) ?? [];
    const drvPits = pitsByDrv.get(dn) ?? [];

    const status: RaceDriverStatus = res?.dns
      ? "DNS"
      : res?.dsq
        ? "DSQ"
        : res?.dnf
          ? "DNF"
          : "FIN";

    const maxDrvLap = [...drvLaps.keys()].reduce((m, l) => (l > m ? l : m), 0);
    const lapsCompleted = res?.numberOfLaps ?? maxDrvLap;
    const position = res?.position ?? lastTrackedPosByDrv.get(dn) ?? null;
    const gridPosition = gridPosByDrv.get(dn) ?? null;
    const gridDelta =
      status === "FIN" && position !== null && gridPosition !== null
        ? gridPosition - position
        : null;

    const pits: RaceDriverPit[] = drvPits.map((p, idx) => {
      const beforeStint = findStintForLap(drvStints, p.lapNumber);
      const afterStint =
        findStintForLap(drvStints, p.lapNumber + 1) ??
        (beforeStint
          ? drvStints.find((st) => st.stintNumber === beforeStint.stintNumber + 1) ?? null
          : null);
      return {
        stopNumber: idx + 1,
        lapNumber: p.lapNumber,
        laneDurationSec: p.laneDuration,
        stopDurationSec: p.stopDuration,
        compoundBefore: (beforeStint?.compound ?? "UNKNOWN").toUpperCase(),
        compoundAfter: afterStint ? (afterStint.compound ?? "UNKNOWN").toUpperCase() : null,
        neutralization: neutByLap.get(p.lapNumber) ?? null,
      };
    });

    const lapPoints: RaceDriverLapPoint[] = [];
    if (gridPosition !== null) {
      lapPoints.push({
        lap: 0,
        position: gridPosition,
        lapDurationSec: null,
        gapToLeaderSec: 0,
        intervalToAheadSec: 0,
        compound: (drvStints[0]?.compound ?? "UNKNOWN").toUpperCase(),
        stintNumber: drvStints[0]?.stintNumber ?? null,
        isPitIn: false,
        isPitOut: false,
        neutralization: null,
        isCleanRacingLap: false,
      });
    }

    const sortedLapNums = [...drvLaps.keys()].sort((a, b) => a - b);
    for (const ln of sortedLapNums) {
      const lap = drvLaps.get(ln)!;
      const st = findStintForLap(drvStints, ln);
      const tracked = trackedByDrvLap.get(`${dn}:${ln}`);
      const isPitIn = pitInKeys.has(`${dn}:${ln}`);
      const isPitOut = lap.isPitOutLap;
      const neutralization = neutByLap.get(ln) ?? null;
      const validDuration =
        lap.lapDuration !== null &&
        Number.isFinite(lap.lapDuration) &&
        lap.lapDuration > 0 &&
        lap.lapDuration >= minPlausible
          ? lap.lapDuration
          : null;
      const isCleanRacingLap =
        validDuration !== null &&
        !isPitIn &&
        !isPitOut &&
        neutralization === null &&
        ln > 1 &&
        (sessionMedianLapSec === null || validDuration <= sessionMedianLapSec * 1.25);

      lapPoints.push({
        lap: ln,
        position: tracked?.position ?? null,
        lapDurationSec: validDuration,
        gapToLeaderSec: tracked?.gapToLeaderSec ?? null,
        intervalToAheadSec: tracked?.intervalToAheadSec ?? null,
        compound: (st?.compound ?? "UNKNOWN").toUpperCase(),
        stintNumber: st?.stintNumber ?? null,
        isPitIn,
        isPitOut,
        neutralization,
        isCleanRacingLap,
      });
    }

    const stints: RaceDriverStint[] = drvStints.map((st) => {
      const reg = computeRaceStintRegression(lapPoints, st.stintNumber);
      return {
        stintNumber: st.stintNumber,
        compound: (st.compound ?? "UNKNOWN").toUpperCase(),
        lapStart: st.lapStart,
        lapEnd: st.lapEnd,
        laps: Math.max(1, st.lapEnd - st.lapStart + 1),
        tyreAgeAtStart: st.tyreAgeAtStart ?? 0,
        cleanLapCount: reg.cleanLapCount,
        cleanStartLap: reg.cleanStartLap,
        cleanEndLap: reg.cleanEndLap,
        avgLapSec: reg.avgLapSec,
        slopeSecPerLap: reg.slopeSecPerLap,
        interceptSec: reg.interceptSec,
      };
    });

    const rawFast = rawFastestByDrv.get(dn) ?? null;
    const fastestLap: RaceDriverFastestLap | null =
      rawFast && sessionFastestLap
        ? {
            ...rawFast,
            gapToSessionFastestSec: Math.max(0, rawFast.lapDurationSec - sessionFastestLap.lapDurationSec),
          }
        : null;

    const isSessionFastestLap =
      sessionFastestLap !== null &&
      sessionFastestLap.driverNumber === dn &&
      fastestLap !== null &&
      fastestLap.lapNumber === sessionFastestLap.lapNumber;

    drivers.push({
      driverNumber: dn,
      driverAbbr: drv?.driverAbbr ?? String(dn),
      fullName: drv?.fullName ?? drv?.driverAbbr ?? String(dn),
      teamName: drv?.teamName ?? "Unknown",
      position,
      gridPosition,
      gridDelta,
      status,
      lapsCompleted,
      points: res?.points ?? null,
      durationSec: res?.durationSec ?? null,
      gapToLeader: res?.gapToLeader && res.gapToLeader.trim() !== "" ? res.gapToLeader.trim() : null,
      pitCount: pits.length,
      fastestLap,
      isSessionFastestLap,
      stints,
      pits,
      laps: lapPoints,
    });
  }

  // Sort: FIN with position asc, then DNF/DSQ by lapsCompleted desc, then DNS, then driverNumber.
  const statusRank = (s: RaceDriverStatus): number => {
    if (s === "FIN") return 0;
    if (s === "DNF") return 1;
    if (s === "DSQ") return 2;
    return 3;
  };
  drivers.sort((a, b) => {
    const rA = statusRank(a.status);
    const rB = statusRank(b.status);
    if (rA !== rB) return rA - rB;
    if (a.status === "FIN") {
      const pA = a.position ?? 999;
      const pB = b.position ?? 999;
      if (pA !== pB) return pA - pB;
    } else if (a.status === "DNF" || a.status === "DSQ") {
      if (a.lapsCompleted !== b.lapsCompleted) return b.lapsCompleted - a.lapsCompleted;
    }
    return a.driverNumber - b.driverNumber;
  });

  // Aggregate post-race strategy summaries across classified finishers.
  const stopCounts = new Map<number, number>();
  const seqCounts = new Map<string, { sequence: string[]; count: number }>();
  for (const d of drivers) {
    if (d.status !== "FIN") continue;
    stopCounts.set(d.pitCount, (stopCounts.get(d.pitCount) ?? 0) + 1);
    if (d.stints.length > 0) {
      const seq = d.stints.map((s) => s.compound);
      const key = seq.join("-");
      const existing = seqCounts.get(key);
      if (existing) existing.count++;
      else seqCounts.set(key, { sequence: seq, count: 1 });
    }
  }

  const stopCountDistribution = [...stopCounts.entries()]
    .map(([stops, count]) => ({ stops, count }))
    .sort((a, b) => a.stops - b.stops);

  const commonCompoundSequences = [...seqCounts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const actualPitLoss = estimateCircuitPitLoss(bundle, { isSameSeasonFallback: false });
  const fuelProfile = buildRaceFuelProfile({
    sessionType: bundle.session.sessionType,
    totalLaps,
    gpRaceLaps: options?.gpRaceLaps,
  });

  return {
    session: bundle.session,
    totalLaps,
    gridSource,
    isPreliminary: !bundle.session.isFinal,
    neutralizations,
    sessionFastestLap,
    sessionMedianLapSec,
    fuelProfile,
    strategySummary: {
      actualPitLoss,
      fastestPitStop,
      stopCountDistribution,
      commonCompoundSequences,
    },
    drivers,
  };
}
