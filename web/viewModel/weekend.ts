/**
 * Pure view-model helpers and API types for the Weekend workspace.
 * Zero DOM dependencies, zero raw hex colors (only CSS token variables).
 */
import type { DegradationAnalysis } from "../../engine/degradation";
import { median } from "../../engine/laps";
import type { LongRunAnalysis, RaceFuelProfile } from "../../engine/longRun";
import type { PitLossEstimate } from "../../engine/pitLoss";
import type { QualifyingAnalysis } from "../../engine/qualifying";
import {
  computeRaceStintRegression,
  type RaceAnalysis,
  type RaceDriverStint,
  type RaceDriverSummary,
  type RaceNeutralizationSpan,
  type RaceNeutralizationType,
} from "../../engine/raceAnalysis";
import type {
  DriverH2hComparison,
  SeasonH2hCatalog,
} from "../../engine/seasonH2h";
import type {
  StandingsTrendResult,
  StandingsTrendSeries,
} from "../../engine/standingsTrend";
import type { PitWindow, StrategyCandidate, StrategyResult } from "../../engine/strategy";
import type { WeatherRainSummary, WeatherSummary } from "../../engine/weather";
import type { DryCompound, SeasonOverviewDataset, SessionMeta } from "../../engine/weekendTypes";
import type { ChartBandInput, LineDraggableSegmentInput, LineSeriesInput } from "./chart";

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
export type RacePrimaryChart = "lapTime" | "position" | "gap";

export function orderRaceCharts(primary: RacePrimaryChart): {
  primary: RacePrimaryChart;
  secondary: [RacePrimaryChart, RacePrimaryChart];
} {
  switch (primary) {
    case "position":
      return { primary: "position", secondary: ["lapTime", "gap"] };
    case "gap":
      return { primary: "gap", secondary: ["lapTime", "position"] };
    default:
      return { primary: "lapTime", secondary: ["position", "gap"] };
  }
}

export interface StintRangeOverride {
  startLap: number;
  endLap: number;
}

export function stintRangeKey(driverNumber: number, stintNumber: number): string {
  return `${driverNumber}:${stintNumber}`;
}

export interface ComputedDriverStintRegression {
  key: string;
  driverNumber: number;
  driverAbbr: string;
  teamName: string;
  stintNumber: number;
  compound: string;
  lapStart: number;
  lapEnd: number;
  validCleanLaps: number[];
  activeStartLap: number | null;
  activeEndLap: number | null;
  cleanLapCount: number;
  avgLapSec: number | null;
  slopeSecPerLap: number | null;
  interceptSec: number | null;
  isEdited: boolean;
}

export function computeActiveStintRegressions(
  drivers: readonly RaceDriverSummary[],
  overrides: Readonly<Record<string, StintRangeOverride>> = {},
): ComputedDriverStintRegression[] {
  const out: ComputedDriverStintRegression[] = [];
  for (const d of drivers) {
    for (const st of d.stints) {
      const key = stintRangeKey(d.driverNumber, st.stintNumber);
      const full = computeRaceStintRegression(d.laps, st.stintNumber);
      const override = overrides[key];
      let active = full;
      if (override && full.cleanLaps.length >= 2) {
        const sub = computeRaceStintRegression(d.laps, st.stintNumber, override);
        if (sub.cleanLapCount >= 2) {
          active = sub;
        }
      }
      const isEdited =
        active.cleanStartLap !== full.cleanStartLap ||
        active.cleanEndLap !== full.cleanEndLap;

      out.push({
        key,
        driverNumber: d.driverNumber,
        driverAbbr: d.driverAbbr,
        teamName: d.teamName,
        stintNumber: st.stintNumber,
        compound: st.compound,
        lapStart: st.lapStart,
        lapEnd: st.lapEnd,
        validCleanLaps: full.cleanLaps,
        activeStartLap: active.cleanStartLap,
        activeEndLap: active.cleanEndLap,
        cleanLapCount: active.cleanLapCount,
        avgLapSec: active.avgLapSec,
        slopeSecPerLap: active.slopeSecPerLap,
        interceptSec: active.interceptSec,
        isEdited,
      });
    }
  }
  return out;
}

export function formatStintRegressionSummary(
  reg: Pick<ComputedDriverStintRegression, "avgLapSec" | "slopeSecPerLap">,
): string {
  const parts: string[] = [];
  if (reg.avgLapSec !== null && Number.isFinite(reg.avgLapSec)) {
    parts.push(`Avg ${formatLapSec(reg.avgLapSec)}`);
  }
  if (reg.slopeSecPerLap !== null && Number.isFinite(reg.slopeSecPerLap)) {
    parts.push(formatSlopeSec(reg.slopeSecPerLap));
  }
  return parts.join(" · ");
}

export function buildStintRegressionSegments(
  regressions: readonly ComputedDriverStintRegression[],
  dashedSet: ReadonlySet<number>,
  getColor: (teamName: string) => string,
): LineDraggableSegmentInput[] {
  const segments: LineDraggableSegmentInput[] = [];
  for (const reg of regressions) {
    if (
      reg.activeStartLap === null ||
      reg.activeEndLap === null ||
      reg.activeEndLap <= reg.activeStartLap ||
      reg.slopeSecPerLap === null ||
      reg.interceptSec === null
    ) {
      continue;
    }
    const startY = reg.interceptSec;
    const endY = reg.interceptSec + reg.slopeSecPerLap * (reg.activeEndLap - reg.activeStartLap);
    const comp = compoundShort(reg.compound);
    const summary = formatStintRegressionSummary(reg);
    segments.push({
      id: reg.key,
      label: `${reg.driverAbbr} S${reg.stintNumber} (${comp})`,
      color: getColor(reg.teamName),
      dashed: dashedSet.has(reg.driverNumber),
      startX: reg.activeStartLap,
      startY,
      endX: reg.activeEndLap,
      endY,
      validXs: reg.validCleanLaps,
      isEdited: reg.isEdited,
      liveReadout: `${reg.driverAbbr} S${reg.stintNumber} (${comp}) · L${reg.activeStartLap}–L${reg.activeEndLap} · ${summary}`,
    });
  }
  return segments;
}

export interface StrategyComparisonDriverRow {
  driverNumber: number;
  driverAbbr: string;
  teamName: string;
  position: number | null;
  stints: RaceDriverStint[];
  pitLaps: number[];
  pitCount: number;
  overlayWindows: PitWindow[];
  overlayLabel: string | null;
}

export interface StrategyComparisonCompoundRow {
  compound: DryCompound;
  preRaceDegSecPerLap: number | null;
  preRaceSynthesized: boolean;
  actualStintCount: number;
  actualRawSlopeSecPerLap: number | null;
  actualFuelCorrectedDegSecPerLap: number | null;
  degDeltaSecPerLap: number | null;
}

export interface StrategyComparisonViewModel {
  available: boolean;
  reason?: string;
  neutralizationCount: number;
  usedWetTyres: boolean;
  contextNotes: string[];
  pitLoss: {
    estimatedSec: number | null;
    estimatedLabel: string | null;
    actualSec: number | null;
    actualMethod: string;
    deltaSec: number | null;
  };
  stops: {
    predicted: number | null;
    actualModal: number | null;
    winnerAbbr: string | null;
    winnerStops: number | null;
    matched: boolean;
    distribution: { stops: number; count: number }[];
  };
  compounds: {
    predictedSequence: DryCompound[] | null;
    mostCommonActual: { sequence: string[]; count: number } | null;
    winnerSequence: string[];
    winnerMatchedCandidateRank: number | null;
    modalMatchedCandidateRank: number | null;
  };
  firstPit: {
    predictedWindow: PitWindow | null;
    actualMedianLap: number | null;
    errorLaps: number | null;
    inWindowCount: number;
    top10PittersCount: number;
  };
  driverRows: StrategyComparisonDriverRow[];
  degradationRows: StrategyComparisonCompoundRow[];
}

function sameSequence(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.toUpperCase() !== b[i]!.toUpperCase()) return false;
  }
  return true;
}

function findCandidateRank(
  candidates: readonly StrategyCandidate[],
  sequence: readonly string[],
): number | null {
  if (sequence.length === 0) return null;
  const idx = candidates.findIndex((c) => sameSequence(c.compounds, sequence));
  return idx >= 0 ? idx + 1 : null;
}

export function buildStrategyComparison(
  strategyRes: StrategyResponse,
  raceRes: RaceResponse,
): StrategyComparisonViewModel {
  const { strategy, pitLoss } = strategyRes;
  const finishers = raceRes.drivers.filter((d) => d.status === "FIN");
  const winner =
    finishers.find((d) => d.position === 1) ?? finishers[0] ?? raceRes.drivers[0] ?? null;

  const neutralizationCount = raceRes.neutralizations.length;
  let wetStintCount = 0;
  for (const d of raceRes.drivers) {
    for (const s of d.stints) {
      if (s.compound === "INTERMEDIATE" || s.compound === "WET") wetStintCount++;
    }
  }
  const usedWetTyres = wetStintCount >= 4;
  const contextNotes: string[] = [];
  if (usedWetTyres) {
    contextNotes.push("Wet or intermediate tyres were used; the pre-race estimate assumes dry conditions.");
  }
  if (neutralizationCount > 0) {
    contextNotes.push(
      `${neutralizationCount} neutralization period${neutralizationCount === 1 ? "" : "s"} (SC/VSC/red flag) occurred; pit timing and stop counts may reflect opportunistic stops.`,
    );
  }

  const estPitSec = pitLoss?.estimatedPitLossSec ?? null;
  const actPitSec = raceRes.strategySummary.actualPitLoss.estimatedPitLossSec ?? null;
  const pitDeltaSec =
    estPitSec !== null && actPitSec !== null ? actPitSec - estPitSec : null;

  const top10 = finishers.slice(0, 10);
  const distribution = raceRes.strategySummary.stopCountDistribution;
  let actualModal: number | null = null;
  if (distribution.length > 0) {
    const maxCount = Math.max(...distribution.map((e) => e.count));
    const tied = distribution.filter((e) => e.count === maxCount);
    if (tied.length === 1) {
      actualModal = tied[0]!.stops;
    } else {
      const top10Counts = new Map<number, number>();
      for (const d of top10) {
        top10Counts.set(d.pitCount, (top10Counts.get(d.pitCount) ?? 0) + 1);
      }
      tied.sort((a, b) => {
        const ta = top10Counts.get(a.stops) ?? 0;
        const tb = top10Counts.get(b.stops) ?? 0;
        if (ta !== tb) return tb - ta;
        if (winner && a.stops === winner.pitCount) return -1;
        if (winner && b.stops === winner.pitCount) return 1;
        return a.stops - b.stops;
      });
      actualModal = tied[0]!.stops;
    }
  }

  const best = strategy.available ? strategy.bestOverall : null;
  const predictedStops = best?.stops ?? null;
  const predictedSequence = best?.compounds ?? null;
  const mostCommonActual = raceRes.strategySummary.commonCompoundSequences[0] ?? null;
  const winnerSequence = winner ? winner.stints.map((s) => s.compound) : [];

  const predictedWindow = best?.pitWindows[0] ?? null;
  const top10FirstPits: number[] = [];
  for (const d of top10) {
    if (d.pits.length > 0) {
      top10FirstPits.push(d.pits[0]!.lapNumber);
    }
  }
  const actualMedianLap = median(top10FirstPits);
  const errorLaps =
    actualMedianLap !== null && predictedWindow
      ? actualMedianLap - predictedWindow.optimalLap
      : null;

  let inWindowCount = 0;
  if (predictedWindow) {
    for (const d of top10) {
      if (d.pits.length === 0) continue;
      const candidateForStops =
        d.pitCount === 1
          ? strategy.bestOneStop ?? best
          : d.pitCount === 2
            ? strategy.bestTwoStop ?? best
            : best;
      const w = candidateForStops?.pitWindows[0] ?? predictedWindow;
      const lap = d.pits[0]!.lapNumber;
      if (lap >= w.minLap && lap <= w.maxLap) {
        inWindowCount++;
      }
    }
  }

  const driverRows: StrategyComparisonDriverRow[] = finishers.slice(0, 5).map((d) => {
    const matchedCandidate =
      d.pitCount === 1
        ? strategy.bestOneStop ?? best
        : d.pitCount === 2
          ? strategy.bestTwoStop ?? best
          : best;
    return {
      driverNumber: d.driverNumber,
      driverAbbr: d.driverAbbr,
      teamName: d.teamName,
      position: d.position,
      stints: d.stints,
      pitLaps: d.pits.map((p) => p.lapNumber),
      pitCount: d.pitCount,
      overlayWindows: matchedCandidate?.pitWindows ?? [],
      overlayLabel: matchedCandidate
        ? `vs ${matchedCandidate.stops}-stop est. (${matchedCandidate.compounds.map(compoundShort).join("→")})`
        : null,
    };
  });

  const DRY_COMPOUNDS: readonly DryCompound[] = ["SOFT", "MEDIUM", "HARD"];
  const degradationRows: StrategyComparisonCompoundRow[] = DRY_COMPOUNDS.map((compound) => {
    const used = strategy.available ? strategy.compoundsUsed[compound] : undefined;
    const preRaceDegSecPerLap = used?.degSecPerLap ?? null;
    const preRaceSynthesized = used?.synthesized ?? false;
    const rawSlopes: number[] = [];
    for (const d of raceRes.drivers) {
      for (const st of d.stints) {
        if (
          st.compound === compound &&
          st.cleanLapCount >= 5 &&
          st.slopeSecPerLap !== null &&
          Number.isFinite(st.slopeSecPerLap)
        ) {
          rawSlopes.push(st.slopeSecPerLap);
        }
      }
    }
    const actualRawSlopeSecPerLap = median(rawSlopes);
    const actualFuelCorrectedDegSecPerLap =
      actualRawSlopeSecPerLap !== null
        ? actualRawSlopeSecPerLap + raceRes.fuelProfile.fuelPerLapSec
        : null;
    const degDeltaSecPerLap =
      actualFuelCorrectedDegSecPerLap !== null && preRaceDegSecPerLap !== null
        ? actualFuelCorrectedDegSecPerLap - preRaceDegSecPerLap
        : null;

    return {
      compound,
      preRaceDegSecPerLap,
      preRaceSynthesized,
      actualStintCount: rawSlopes.length,
      actualRawSlopeSecPerLap,
      actualFuelCorrectedDegSecPerLap,
      degDeltaSecPerLap,
    };
  });

  return {
    available: strategy.available,
    reason: strategy.reason,
    neutralizationCount,
    usedWetTyres,
    contextNotes,
    pitLoss: {
      estimatedSec: estPitSec,
      estimatedLabel: pitLoss?.label ?? null,
      actualSec: actPitSec,
      actualMethod: raceRes.strategySummary.actualPitLoss.method,
      deltaSec: pitDeltaSec,
    },
    stops: {
      predicted: predictedStops,
      actualModal,
      winnerAbbr: winner?.driverAbbr ?? null,
      winnerStops: winner?.pitCount ?? null,
      matched: predictedStops !== null && actualModal !== null && predictedStops === actualModal,
      distribution,
    },
    compounds: {
      predictedSequence,
      mostCommonActual,
      winnerSequence,
      winnerMatchedCandidateRank: findCandidateRank(strategy.topStrategies, winnerSequence),
      modalMatchedCandidateRank: mostCommonActual
        ? findCandidateRank(strategy.topStrategies, mostCommonActual.sequence)
        : null,
    },
    firstPit: {
      predictedWindow,
      actualMedianLap,
      errorLaps,
      inWindowCount,
      top10PittersCount: top10FirstPits.length,
    },
    driverRows,
    degradationRows,
  };
}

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

export function formatPitLossMethod(method: string): string {
  switch (method) {
    case "net_race_loss":
      return "Net race pit loss";
    case "lane_duration":
      return "Pit-lane duration";
    case "none":
      return "No pit-loss sample";
    default:
      return method.replace(/_/g, " ");
  }
}

export function formatPitLossLabel(label: string): string {
  return label.replace("(same-season test)", "(same-season race)");
}

export function formatWeekendError(error: string | null): string {
  if (!error) return "Could not load session data. Try again.";
  if (error === "HTTP 500") return "Server error (HTTP 500). Try again.";
  if (error === "HTTP 503") return "Session database unavailable (HTTP 503).";
  if (error === "HTTP 404") return "Session data not found (HTTP 404).";
  return error;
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
