/**
 * Pure domain types for per-session OpenF1 data loaded from `f1gstats-sessions.sqlite`.
 * Matches `F1GStats/docs/SESSIONS_CONTRACT.md` (schema_version >= 1).
 */

export type DryCompound = "SOFT" | "MEDIUM" | "HARD";
export type TyreCompound = DryCompound | "INTERMEDIATE" | "WET" | "UNKNOWN";

export interface SessionMeta {
  sessionKey: number;
  season: number;
  round: number;
  raceName: string;
  circuitId: string | null;
  circuitName: string | null;
  circuitShortName: string | null;
  location: string | null;
  countryName: string | null;
  meetingKey: number;
  sessionType: string;
  sessionName: string;
  dateStart: string;
  dateEnd: string | null;
  isFinal: boolean;
  fetchedAt: string;
}

export interface SessionDriver {
  driverNumber: number;
  driverAbbr: string;
  fullName: string | null;
  teamName: string | null;
  teamColour: string | null;
  countryCode: string | null;
}

export interface SessionLap {
  driverNumber: number;
  lapNumber: number;
  dateStart: string | null;
  lapDuration: number | null;
  durationSector1: number | null;
  durationSector2: number | null;
  durationSector3: number | null;
  isPitOutLap: boolean;
  i1Speed: number | null;
  i2Speed: number | null;
  stSpeed: number | null;
}

export interface SessionStint {
  driverNumber: number;
  stintNumber: number;
  compound: string | null;
  lapStart: number;
  lapEnd: number;
  tyreAgeAtStart: number | null;
}

export interface SessionPit {
  driverNumber: number;
  lapNumber: number;
  date: string | null;
  laneDuration: number | null;
  stopDuration: number | null;
}

export interface SessionWeather {
  date: string;
  airTemperature: number | null;
  trackTemperature: number | null;
  humidity: number | null;
  pressure: number | null;
  rainfall: boolean | null;
  windDirection: number | null;
  windSpeed: number | null;
}

export interface SessionRaceControl {
  date: string | null;
  lapNumber: number | null;
  driverNumber: number | null;
  category: string | null;
  flag: string | null;
  scope: string | null;
  sector: number | null;
  qualifyingPhase: number | null;
  message: string | null;
}

export interface SessionResultRow {
  driverNumber: number;
  position: number | null;
  numberOfLaps: number | null;
  points: number | null;
  dnf: boolean;
  dns: boolean;
  dsq: boolean;
  durationSec: number | null;
  gapToLeader: string | null;
  q1Sec: number | null;
  q2Sec: number | null;
  q3Sec: number | null;
}

export interface SessionGridRow {
  driverNumber: number;
  position: number;
  lapDuration: number | null;
}

export interface SessionBundle {
  session: SessionMeta;
  drivers: SessionDriver[];
  laps: SessionLap[];
  stints: SessionStint[];
  pits: SessionPit[];
  weather: SessionWeather[];
  raceControl: SessionRaceControl[];
  results: SessionResultRow[];
  startingGrid: SessionGridRow[];
}

export type CompetitiveSessionType = "Qualifying" | "Sprint Qualifying" | "Race" | "Sprint";

export interface SeasonCompetitiveSession {
  sessionKey: number;
  round: number;
  raceName: string;
  sessionType: CompetitiveSessionType;
  dateStart: string;
  isFinal: boolean;
  fetchedAt: string;
}

export interface SeasonDriverEntry {
  driverAbbr: string;
  driverNumber: number;
  fullName: string;
  teamName: string;
}

export interface SeasonSessionResultInput {
  sessionKey: number;
  round: number;
  raceName: string;
  sessionType: CompetitiveSessionType;
  driverNumber: number;
  driverAbbr: string;
  fullName: string;
  teamName: string;
  position: number | null;
  gridPosition: number | null;
  points: number;
  dnf: boolean;
  dns: boolean;
  dsq: boolean;
  q1Sec: number | null;
  q2Sec: number | null;
  q3Sec: number | null;
  bestLapSec: number | null;
}

export interface SeasonOverviewDataset {
  season: number;
  sessions: SeasonCompetitiveSession[];
  results: SeasonSessionResultInput[];
}
