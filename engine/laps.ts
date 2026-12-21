/**
 * Pure lap cleaning and timestamp utilities for OpenF1 session bundles.
 * No I/O, no `new Date(`.
 */
import type { DryCompound, SessionBundle, SessionRaceControl, SessionStint } from "./weekendTypes";

export interface NeutralizedInterval {
  startMs: number;
  endMs: number;
}

export interface CleanLap {
  driverNumber: number;
  driverAbbr: string;
  teamName: string;
  lapNumber: number;
  lapDuration: number;
  durationSector1: number | null;
  durationSector2: number | null;
  durationSector3: number | null;
  stintNumber: number;
  compound: string;
  tyreAgeAtStart: number;
  stintLapIndex: number;
  dateStartMs: number | null;
}

export interface CleanLapsResult {
  laps: CleanLap[];
  dropped: {
    invalidTime: number;
    pitLap: number;
    neutralized: number;
    outlier: number;
  };
}

const ISO_UTC_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|([+-])(\d{2}):(\d{2}))?$/;

/** Pure ISO-8601 UTC timestamp parser using Date.UTC (never `new Date(`). */
export function parseIsoUtcMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const match = ISO_UTC_RE.exec(iso.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const fracRaw = match[7] ?? "";
  const ms = fracRaw.length > 0 ? Math.round(Number(`0.${fracRaw}`) * 1000) : 0;

  let utcMs = Date.UTC(year, month, day, hour, minute, second, ms);
  if (match[9] && match[10] && match[11]) {
    const sign = match[9] === "+" ? 1 : -1;
    const offMin = Number(match[10]) * 60 + Number(match[11]);
    utcMs -= sign * offMin * 60_000;
  }
  return Number.isFinite(utcMs) ? utcMs : null;
}

export function isDryCompound(c: string | null | undefined): c is DryCompound {
  return c === "SOFT" || c === "MEDIUM" || c === "HARD";
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export interface LinearRegressionResult {
  slope: number;
  intercept: number;
  r2: number;
  n: number;
}

/** Robust Theil-Sen regression (median pairwise slope + median intercept). */
export function theilSenRegression(
  xs: readonly number[],
  ys: readonly number[],
): LinearRegressionResult | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return null;

  const slopes: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dx = xs[j]! - xs[i]!;
      if (dx !== 0) {
        slopes.push((ys[j]! - ys[i]!) / dx);
      }
    }
  }
  if (slopes.length === 0) return null;

  const slope = median(slopes)!;
  const intercepts: number[] = [];
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    intercepts.push(ys[i]! - slope * xs[i]!);
    sumY += ys[i]!;
  }
  const intercept = median(intercepts)!;
  const meanY = sumY / n;

  let syy = 0;
  let sse = 0;
  for (let i = 0; i < n; i++) {
    const dy = ys[i]! - meanY;
    syy += dy * dy;
    const err = ys[i]! - (intercept + slope * xs[i]!);
    sse += err * err;
  }
  const r2 = syy === 0 ? 1 : Math.max(0, 1 - sse / syy);
  return { slope, intercept, r2, n };
}

export function extractNeutralizedLaps(raceControl: readonly SessionRaceControl[]): Set<number> {
  const flagged = new Set<number>();
  for (const rc of raceControl) {
    if (rc.lapNumber === null || rc.lapNumber < 1) continue;
    const cat = (rc.category ?? "").trim();
    const flag = (rc.flag ?? "").trim().toUpperCase();
    const msg = (rc.message ?? "").toUpperCase();

    if (
      cat === "SafetyCar" ||
      flag === "RED" ||
      flag === "DOUBLE YELLOW" ||
      msg.includes("SAFETY CAR") ||
      msg.includes("VSC") ||
      msg.includes("RED FLAG")
    ) {
      flagged.add(rc.lapNumber);
    }
  }
  return flagged;
}

export function extractNeutralizedIntervals(
  raceControl: readonly SessionRaceControl[],
): NeutralizedInterval[] {
  const timed = raceControl
    .map((rc) => ({ rc, ms: parseIsoUtcMs(rc.date) }))
    .filter((item): item is { rc: SessionRaceControl; ms: number } => item.ms !== null)
    .sort((a, b) => a.ms - b.ms);

  const intervals: NeutralizedInterval[] = [];
  let activeStartMs: number | null = null;

  for (const { rc, ms } of timed) {
    const flag = (rc.flag ?? "").trim().toUpperCase();
    const msg = (rc.message ?? "").toUpperCase();

    const isStart =
      flag === "RED" || msg.includes("RED FLAG") || msg.includes("VSC DEPLOYED");
    const isEnd =
      flag === "GREEN" ||
      msg.includes("TRACK CLEAR") ||
      msg.includes("SESSION STARTED") ||
      msg.includes("VSC ENDING");

    if (isStart && activeStartMs === null) {
      activeStartMs = ms;
    } else if (isEnd && activeStartMs !== null) {
      if (ms >= activeStartMs) {
        intervals.push({ startMs: activeStartMs, endMs: ms });
      }
      activeStartMs = null;
    }
  }
  return intervals;
}

function isInNeutralizedInterval(
  dateStartMs: number | null,
  lapDurationSec: number,
  intervals: readonly NeutralizedInterval[],
): boolean {
  if (dateStartMs === null || intervals.length === 0) return false;
  const lapEndMs = dateStartMs + lapDurationSec * 1000;
  for (const interval of intervals) {
    if (dateStartMs <= interval.endMs && lapEndMs >= interval.startMs) {
      return true;
    }
  }
  return false;
}

export function cleanSessionLaps(
  bundle: SessionBundle,
  options?: { outlierThreshold?: number },
): CleanLapsResult {
  const outlierThreshold = options?.outlierThreshold ?? 1.07;

  const driverMap = new Map(bundle.drivers.map((d) => [d.driverNumber, d]));

  const stintByDrvLap = new Map<string, SessionStint>();
  const maxStintByDrv = new Map<number, number>();
  for (const st of bundle.stints) {
    const prevMax = maxStintByDrv.get(st.driverNumber) ?? 0;
    if (st.stintNumber > prevMax) maxStintByDrv.set(st.driverNumber, st.stintNumber);
    for (let ln = st.lapStart; ln <= st.lapEnd; ln++) {
      stintByDrvLap.set(`${st.driverNumber}:${ln}`, st);
    }
  }

  const pitInKeys = new Set<string>();
  for (const p of bundle.pits) {
    pitInKeys.add(`${p.driverNumber}:${p.lapNumber}`);
  }
  for (const st of bundle.stints) {
    const maxSt = maxStintByDrv.get(st.driverNumber) ?? st.stintNumber;
    if (st.stintNumber < maxSt) {
      pitInKeys.add(`${st.driverNumber}:${st.lapEnd}`);
    }
  }

  const neutralizedLaps = extractNeutralizedLaps(bundle.raceControl);
  const neutralizedIntervals = extractNeutralizedIntervals(bundle.raceControl);

  const dropped = {
    invalidTime: 0,
    pitLap: 0,
    neutralized: 0,
    outlier: 0,
  };

  // Plausible lap-time floor to reject corrupt ultra-short partial lap records from OpenF1.
  const plausibleDurations: number[] = [];
  for (const lap of bundle.laps) {
    if (
      !lap.isPitOutLap &&
      lap.lapDuration !== null &&
      Number.isFinite(lap.lapDuration) &&
      lap.lapDuration >= 45
    ) {
      plausibleDurations.push(lap.lapDuration);
    }
  }
  let minPlausible = 0;
  if (plausibleDurations.length >= 4) {
    plausibleDurations.sort((a, b) => a - b);
    const q25 = plausibleDurations[Math.floor(plausibleDurations.length * 0.25)]!;
    minPlausible = q25 * 0.78;
  }

  const candidates: CleanLap[] = [];
  for (const lap of bundle.laps) {
    if (
      lap.lapDuration === null ||
      !Number.isFinite(lap.lapDuration) ||
      lap.lapDuration <= 0 ||
      lap.lapDuration < minPlausible
    ) {
      dropped.invalidTime++;
      continue;
    }
    const key = `${lap.driverNumber}:${lap.lapNumber}`;
    if (lap.isPitOutLap || pitInKeys.has(key)) {
      dropped.pitLap++;
      continue;
    }
    const dateStartMs = parseIsoUtcMs(lap.dateStart);
    if (
      neutralizedLaps.has(lap.lapNumber) ||
      isInNeutralizedInterval(dateStartMs, lap.lapDuration, neutralizedIntervals)
    ) {
      dropped.neutralized++;
      continue;
    }

    const driver = driverMap.get(lap.driverNumber);
    const stint = stintByDrvLap.get(key);
    candidates.push({
      driverNumber: lap.driverNumber,
      driverAbbr: driver?.driverAbbr ?? String(lap.driverNumber),
      teamName: driver?.teamName ?? "Unknown",
      lapNumber: lap.lapNumber,
      lapDuration: lap.lapDuration,
      durationSector1: lap.durationSector1,
      durationSector2: lap.durationSector2,
      durationSector3: lap.durationSector3,
      stintNumber: stint?.stintNumber ?? 1,
      compound: (stint?.compound ?? "UNKNOWN").toUpperCase(),
      tyreAgeAtStart: stint?.tyreAgeAtStart ?? 0,
      stintLapIndex: stint ? Math.max(0, lap.lapNumber - stint.lapStart) : 0,
      dateStartMs,
    });
  }

  // Group medians for outlier rejection: prefer stint median (>= 3 laps), else driver median.
  const byStint = new Map<string, number[]>();
  const byDriver = new Map<number, number[]>();
  for (const c of candidates) {
    const sKey = `${c.driverNumber}:${c.stintNumber}`;
    const sList = byStint.get(sKey) ?? [];
    sList.push(c.lapDuration);
    byStint.set(sKey, sList);

    const dList = byDriver.get(c.driverNumber) ?? [];
    dList.push(c.lapDuration);
    byDriver.set(c.driverNumber, dList);
  }

  const stintMedians = new Map<string, number>();
  for (const [k, vals] of byStint) {
    if (vals.length >= 3) {
      const m = median(vals);
      if (m !== null) stintMedians.set(k, m);
    }
  }
  const driverMedians = new Map<number, number>();
  for (const [k, vals] of byDriver) {
    const m = median(vals);
    if (m !== null) driverMedians.set(k, m);
  }

  // Track fastest dry laps per session and per driver so cool-down-majority stints cannot hijack stintMedians.
  let sessionDryFastest = Infinity;
  const driverDryFastest = new Map<number, number>();
  for (const c of candidates) {
    if (!isDryCompound(c.compound)) continue;
    if (c.lapDuration < sessionDryFastest) sessionDryFastest = c.lapDuration;
    const prev = driverDryFastest.get(c.driverNumber);
    if (prev === undefined || c.lapDuration < prev) {
      driverDryFastest.set(c.driverNumber, c.lapDuration);
    }
  }

  const laps: CleanLap[] = [];
  for (const c of candidates) {
    const rawRef =
      stintMedians.get(`${c.driverNumber}:${c.stintNumber}`) ??
      driverMedians.get(c.driverNumber) ??
      c.lapDuration;
    let ref = rawRef;
    if (isDryCompound(c.compound) && Number.isFinite(sessionDryFastest)) {
      const drvFast = driverDryFastest.get(c.driverNumber) ?? sessionDryFastest;
      const dryCeilingRef = Math.min(sessionDryFastest * 1.1, drvFast * 1.05);
      ref = Math.min(rawRef, dryCeilingRef);
    }
    if (c.lapDuration > ref * outlierThreshold) {
      dropped.outlier++;
      continue;
    }
    laps.push(c);
  }

  return { laps, dropped };
}
