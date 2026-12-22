/**
 * Read-only loader + in-memory memoization for the Weekend API.
 * Cache entries are keyed by resource + `fetched_at` + file mtime so refreshes invalidate automatically.
 */
import { statSync } from "node:fs";
import {
  findReferenceRaceSession,
  findRoundQualifyingSession,
  hasSessionsDb,
  loadRoundPracticeBundles,
  loadSeasonOverviewData,
  loadSessionBundle,
  loadSessionMeta,
  loadSessionsIndex,
  type SessionsIndex,
} from "../data/loadSessions";
import type { SeasonOverviewDataset, SessionBundle, SessionMeta } from "../engine/weekendTypes";

export class WeekendLoader {
  private readonly memo = new Map<string, unknown>();

  constructor(private readonly dbPath: string) {}

  isAvailable(): boolean {
    return hasSessionsDb(this.dbPath);
  }

  getDbPath(): string {
    return this.dbPath;
  }

  private fileStamp(): string {
    try {
      const st = statSync(this.dbPath);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return "missing";
    }
  }

  getOrCompute<T>(key: string, compute: () => T): T {
    const fullKey = `${this.fileStamp()}::${key}`;
    if (this.memo.has(fullKey)) {
      return this.memo.get(fullKey) as T;
    }
    const value = compute();
    this.memo.set(fullKey, value);
    return value;
  }

  getIndex(season?: number): SessionsIndex {
    return loadSessionsIndex(this.dbPath, season);
  }

  getSessionMeta(sessionKey: number): SessionMeta | null {
    return loadSessionMeta(this.dbPath, sessionKey);
  }

  getSessionBundle(sessionKey: number): SessionBundle | null {
    return loadSessionBundle(this.dbPath, sessionKey);
  }

  getRoundPracticeBundles(season: number, round: number): SessionBundle[] {
    return loadRoundPracticeBundles(this.dbPath, season, round);
  }

  findReferenceRace(
    circuitId: string | null,
    targetSeason: number,
  ): { session: SessionMeta; isSameSeasonFallback: boolean } | null {
    return findReferenceRaceSession(this.dbPath, circuitId, targetSeason);
  }

  findRoundQualifying(
    season: number,
    round: number,
    raceSessionType: string,
  ): SessionMeta | null {
    return findRoundQualifyingSession(this.dbPath, season, round, raceSessionType);
  }

  getSeasonOverview(season: number): SeasonOverviewDataset | null {
    return loadSeasonOverviewData(this.dbPath, season);
  }
}
