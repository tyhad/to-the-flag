/**
 * Pure view-model helpers and API types for the Weekend workspace.
 * Zero DOM dependencies, zero raw hex colors (only CSS token variables).
 */
import type { DegradationAnalysis } from "../../engine/degradation";
import { median } from "../../engine/laps";
import type { LongRunAnalysis, RaceFuelProfile } from "../../engine/longRun";
import type { PitLossEstimate } from "../../engine/pitLoss";
import type { QualifyingAnalysis } from "../../engine/qualifying";
import type {
  RaceAnalysis,
  RaceDriverSummary,
  RaceNeutralizationSpan,
  RaceNeutralizationType,
} from "../../engine/raceAnalysis";
import type {
  DriverH2hComparison,
  SeasonH2hCatalog,
} from "../../engine/seasonH2h";
import type {
  StandingsTrendResult,
  StandingsTrendSeries,
} from "../../engine/standingsTrend";
import type { StrategyResult } from "../../engine/strategy";
import type { WeatherRainSummary, WeatherSummary } from "../../engine/weather";
import type { SeasonOverviewDataset, SessionMeta } from "../../engine/weekendTypes";
import type { ChartBandInput, LineSeriesInput } from "./chart";

export type AppMode = "title" | "weekend";
export type WeekendTab = "practice" | "qualifying" | "strategy" | "race" | "season";
export type SeasonSubTab = "h2h" | "standings";
export type StandingsEntity = "drivers" | "constructors";
export type StandingsMetric = "points" | "position" | "gap";
export type StandingsPreset = "top5" | "top10" | "all";

export interface WeekendRoundSummary {
  season: number;
  round: number;
  raceName: string;
  circuitId: string | null;
  circuitName: string | null;
  location: string | null;
  countryName: string | null;
  sessions: SessionMeta[];
}

export interface WeekendIndexResponse {
  available: boolean;
  message?: string;
  schemaVersion?: number;
  seasons: number[];
  selectedSeason: number | null;
  lastFetchedAt: string | null;
  rounds: WeekendRoundSummary[];
}

export interface PracticeResponse {
  session: SessionMeta;
  cleanSummary: {
    totalLaps: number;
    cleanLapCount: number;
    dropped: {
      invalidTime: number;
      pitLap: number;
      neutralized: number;
      outlier: number;
    };
  };
  longRuns: LongRunAnalysis;
  degradation: DegradationAnalysis;
  weather: WeatherSummary;
}

export interface StrategyResponse {
  season: number;
  round: number;
  raceName: string;
  circuitId: string | null;
  circuitName: string | null;
  practiceSessionsUsed: { sessionKey: number; sessionType: string }[];
  pitLoss: PitLossEstimate | null;
  longRuns: LongRunAnalysis | null;
  degradation: DegradationAnalysis;
  strategy: StrategyResult;
}

export type QualifyingResponse = QualifyingAnalysis & { weather: WeatherSummary };
export type RaceResponse = RaceAnalysis & { weather: WeatherSummary };
export type SeasonH2hResponse = SeasonH2hCatalog & {
  dataset: SeasonOverviewDataset;
  selectedComparison?: DriverH2hComparison | null;
};
export type SeasonStandingsResponse = StandingsTrendResult;
export type RaceDriverPreset = "top5" | "top10" | "podium" | "all";

export function compoundColorVar(compound: string | null | undefined): string {
  switch ((compound ?? "").trim().toUpperCase()) {
    case "SOFT":
      return "var(--color-tyre-soft)";
    case "MEDIUM":
      return "var(--color-tyre-medium)";
    case "HARD":
      return "var(--color-tyre-hard)";
    case "INTERMEDIATE":
      return "var(--color-tyre-inter)";
    case "WET":
      return "var(--color-tyre-wet)";
    default:
      return "var(--color-line)";
  }
}

export function compoundShort(compound: string | null | undefined): string {
  switch ((compound ?? "").trim().toUpperCase()) {
    case "SOFT":
      return "S";
    case "MEDIUM":
      return "M";
    case "HARD":
      return "H";
    case "INTERMEDIATE":
      return "I";
    case "WET":
      return "W";
    default:
      return "?";
  }
}

export function formatLapSec(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return "—";
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  if (mins === 0) return rem.toFixed(3);
  return `${mins}:${rem.toFixed(3).padStart(6, "0")}`;
}

export function formatDeltaSec(sec: number | null | undefined, digits = 3): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return "—";
  if (Math.abs(sec) < 0.0005) return `${(0).toFixed(digits)}s`;
  const sign = sec > 0 ? "+" : "-";
  return `${sign}${Math.abs(sec).toFixed(digits)}s`;
}

export function formatSlopeSec(slope: number | null | undefined): string {
  if (slope === null || slope === undefined || !Number.isFinite(slope)) return "—";
  const sign = slope > 0 ? "+" : slope < 0 ? "-" : "";
  return `${sign}${Math.abs(slope).toFixed(3)} s/lap`;
}

export function formatGridDelta(
  delta: number | null | undefined,
): { text: string; tone: "green" | "red" | "muted" } {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) {
    return { text: "—", tone: "muted" };
  }
  if (delta > 0) return { text: `+${delta}`, tone: "green" };
  if (delta < 0) return { text: `${delta}`, tone: "red" };
  return { text: "0", tone: "muted" };
}

export function pickDefaultRound(rounds: readonly WeekendRoundSummary[]): WeekendRoundSummary | null {
  if (rounds.length === 0) return null;
  return [...rounds].sort((a, b) => b.round - a.round)[0] ?? null;
}

export function getPracticeSessions(round: WeekendRoundSummary | null): SessionMeta[] {
  if (!round) return [];
  return round.sessions.filter(
    (s) => s.sessionType === "FP1" || s.sessionType === "FP2" || s.sessionType === "FP3",
  );
}

export function pickDefaultPracticeSession(round: WeekendRoundSummary | null): SessionMeta | null {
  const practice = getPracticeSessions(round);
  if (practice.length === 0) return null;
  return (
    practice.find((s) => s.sessionType === "FP2") ??
    practice.find((s) => s.sessionType === "FP3") ??
    practice.find((s) => s.sessionType === "FP1") ??
    practice[0] ??
    null
  );
}

export function pickQualifyingSession(round: WeekendRoundSummary | null): SessionMeta | null {
  if (!round) return null;
  return round.sessions.find((s) => s.sessionType === "Qualifying") ?? null;
}

export function getRaceSessions(round: WeekendRoundSummary | null): SessionMeta[] {
  if (!round) return [];
  const sessions = round.sessions.filter(
    (s) => s.sessionType === "Race" || s.sessionType === "Sprint",
  );
  return [...sessions].sort((a, b) => {
    if (a.sessionType === b.sessionType) return 0;
    return a.sessionType === "Race" ? -1 : 1;
  });
}

export function pickDefaultRaceSession(round: WeekendRoundSummary | null): SessionMeta | null {
  const races = getRaceSessions(round);
  if (races.length === 0) return null;
  return races.find((s) => s.sessionType === "Race") ?? races[0] ?? null;
}

export function formatRaceDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return "—";
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec - hours * 3600) / 60);
  const rem = sec - hours * 3600 - mins * 60;
  const remStr = rem.toFixed(3).padStart(6, "0");
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${remStr}`;
  }
  return `${mins}:${remStr}`;
}

export function formatRaceGap(
  driver: Pick<RaceDriverSummary, "position" | "status" | "gapToLeader" | "durationSec" | "lapsCompleted">,
  totalLaps: number,
): string {
  if (driver.status === "DNF" || driver.status === "DNS" || driver.status === "DSQ") {
    return driver.status;
  }
  if (driver.position === 1) {
    return formatRaceDuration(driver.durationSec);
  }
  if (driver.gapToLeader) {
    const trimmed = driver.gapToLeader.trim();
    if (/^[+-]/.test(trimmed) || /lap/i.test(trimmed)) return trimmed;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) return `+${asNum.toFixed(3)}s`;
    return trimmed;
  }
  if (totalLaps > 0 && driver.lapsCompleted > 0 && driver.lapsCompleted < totalLaps) {
    const diff = totalLaps - driver.lapsCompleted;
    return `+${diff} ${diff === 1 ? "lap" : "laps"}`;
  }
  return "—";
}

export function neutralizationColorVar(type: RaceNeutralizationType): string {
  switch (type) {
    case "RED":
      return "var(--color-red)";
    case "SC":
      return "var(--color-yellow)";
    case "VSC":
      return "var(--color-orange)";
  }
}

export function buildNeutralizationBands(
  spans: readonly RaceNeutralizationSpan[],
): ChartBandInput[] {
  return spans.map((s, idx) => ({
    id: `${s.type}-${s.startLap}-${s.endLap}-${idx}`,
    xStart: Math.max(0, s.startLap - 0.4),
    xEnd: s.endLap + 0.4,
    label: s.type,
    color: neutralizationColorVar(s.type),
  }));
}

export function pickDefaultRaceDrivers(
  drivers: readonly RaceDriverSummary[],
  preset: RaceDriverPreset,
): number[] {
  if (preset === "all") return drivers.map((d) => d.driverNumber);
  const limit = preset === "podium" ? 3 : preset === "top5" ? 5 : 10;
  return drivers.slice(0, limit).map((d) => d.driverNumber);
}

/**
 * Marks the 2nd+ driver from the same team so line charts can draw them dashed
 * while keeping the contrast-safe team color from teamColorByName().
 */
export function assignTeammateDash(
  drivers: readonly { driverNumber: number; teamName: string }[],
): Set<number> {
  const seenTeams = new Set<string>();
  const dashed = new Set<number>();
  for (const d of drivers) {
    const key = d.teamName.trim().toLowerCase();
    if (seenTeams.has(key)) {
      dashed.add(d.driverNumber);
    } else {
      seenTeams.add(key);
    }
  }
  return dashed;
}

export function sessionBadgeLabel(sessionType: string): string {
  switch (sessionType) {
    case "Qualifying":
      return "Q";
    case "Sprint Qualifying":
      return "SQ";
    case "Sprint":
      return "SPR";
    case "Race":
      return "R";
    default:
      return sessionType;
  }
}

export function resolveAppModeFromSearch(search: string): AppMode {
  const params = new URLSearchParams(search);
  return params.get("mode") === "weekend" ? "weekend" : "title";
}

export function formatTempC(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return `${val.toFixed(1)}°C`;
}

export function formatTempDeltaC(
  delta: number | null | undefined,
): { text: string; tone: "green" | "red" | "muted" } {
  if (delta === null || delta === undefined || !Number.isFinite(delta)) {
    return { text: "—", tone: "muted" };
  }
  if (Math.abs(delta) < 0.05) {
    return { text: "● 0.0°C", tone: "muted" };
  }
  if (delta > 0) {
    return { text: `▲ +${delta.toFixed(1)}°C`, tone: "red" };
  }
  return { text: `▼ ${delta.toFixed(1)}°C`, tone: "green" };
}

export function formatWindMs(speedMs: number | null | undefined): string {
  if (speedMs === null || speedMs === undefined || !Number.isFinite(speedMs)) return "—";
  return `${speedMs.toFixed(1)} m/s`;
}

export function formatRainCondition(rain: WeatherRainSummary): {
  label: string;
  symbol: string;
  detail: string;
  tone: "wet" | "yellow" | "muted";
} {
  if (rain.condition === "wet") {
    return {
      label: "Wet",
      symbol: "☂",
      detail: `${Math.round(rain.rainShare * 100)}% samples wet`,
      tone: "wet",
    };
  }
  if (rain.condition === "mixed") {
    return {
      label: "Mixed",
      symbol: "◔",
      detail: `${Math.round(rain.rainShare * 100)}% samples wet`,
      tone: "yellow",
    };
  }
  return {
    label: "Dry",
    symbol: "●",
    detail: "No rainfall recorded",
    tone: "muted",
  };
}

export function formatQualiGap(
  sec: number | null | undefined,
  pct: number | null | undefined,
): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return "—";
  const sign = sec > 0.0005 ? "+" : sec < -0.0005 ? "-" : "";
  const secStr = `${sign}${Math.abs(sec).toFixed(3)}s`;
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return secStr;
  const pctSign = pct > 0.0005 ? "+" : pct < -0.0005 ? "-" : "";
  return `${secStr} (${pctSign}${Math.abs(pct).toFixed(2)}%)`;
}

export function pickDefaultStandingsIds(
  series: readonly StandingsTrendSeries[],
  preset: StandingsPreset,
): string[] {
  if (preset === "all") return series.map((s) => s.id);
  const limit = preset === "top5" ? 5 : 10;
  return series.slice(0, limit).map((s) => s.id);
}

export function pickDefaultH2hPair(catalog: SeasonH2hCatalog | null | undefined): [string, string] | null {
  if (!catalog) return null;
  const primary = catalog.teammatePairs.find((p) => p.isPrimaryForTeam) ?? catalog.teammatePairs[0];
  if (primary) return [primary.driverA, primary.driverB];
  if (catalog.drivers.length >= 2) {
    return [catalog.drivers[0]!.driverAbbr, catalog.drivers[1]!.driverAbbr];
  }
  return null;
}

/**
 * Anchors the estimated Lap 1 fuel-trend baseline using the median of early-stint
 * clean racing laps (L2–L6) projected back to Lap 1 via `fuelPerLapSec`.
 * Falls back to all clean racing laps when fewer than 2 early clean laps exist.
 */
export function computeFuelAnchorLapSec(
  drivers: readonly RaceDriverSummary[],
  fuelPerLapSec: number,
): number | null {
  if (!Number.isFinite(fuelPerLapSec)) return null;
  const early: number[] = [];
  const all: number[] = [];
  for (const d of drivers) {
    for (const l of d.laps) {
      if (l.lap < 1 || !l.isCleanRacingLap || l.lapDurationSec === null) continue;
      const projectedLap1 = l.lapDurationSec + (l.lap - 1) * fuelPerLapSec;
      all.push(projectedLap1);
      if (l.lap >= 2 && l.lap <= 6) {
        early.push(projectedLap1);
      }
    }
  }
  if (early.length >= 2) return median(early);
  if (all.length > 0) return median(all);
  return null;
}

export function buildRaceFuelTrendSeries(
  fuelProfile: RaceFuelProfile,
  anchorLap1Sec: number | null,
): LineSeriesInput | null {
  if (anchorLap1Sec === null || !Number.isFinite(anchorLap1Sec) || fuelProfile.laps.length < 2) {
    return null;
  }
  return {
    id: "est-fuel-trend",
    label: `Est. fuel & weight slope (−${fuelProfile.fuelPerLapSec.toFixed(3)} s/lap · ~${Math.round(fuelProfile.startMassKg)}→${Math.round(fuelProfile.endMassKg)} kg)`,
    color: "var(--color-accent-text)",
    dashed: true,
    isReference: true,
    points: fuelProfile.laps.map((p) => ({
      x: p.lap,
      y: anchorLap1Sec + p.cumTimeDeltaSec,
      detail: `~${Math.round(p.carMassKg)} kg (${p.fuelRemainingKg.toFixed(0)} kg fuel, ${p.cumTimeDeltaSec === 0 ? "0.00s" : `${p.cumTimeDeltaSec.toFixed(2)}s`})`,
    })),
  };
}
