/**
 * Pure view-model helpers and API types for the Weekend workspace.
 * Zero DOM dependencies, zero raw hex colors (only CSS token variables).
 */
import type { DegradationAnalysis } from "../../engine/degradation";
import type { LongRunAnalysis } from "../../engine/longRun";
import type { PitLossEstimate } from "../../engine/pitLoss";
import type { QualifyingAnalysis } from "../../engine/qualifying";
import type { StrategyResult } from "../../engine/strategy";
import type { SessionMeta } from "../../engine/weekendTypes";

export type AppMode = "title" | "weekend";
export type WeekendTab = "practice" | "qualifying" | "strategy";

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

export type QualifyingResponse = QualifyingAnalysis;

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
