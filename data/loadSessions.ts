/**
 * Read-only loader for `f1gstats-sessions.sqlite` -> plain `SessionBundle` objects.
 * Schema contract: `F1GStats/docs/SESSIONS_CONTRACT.md` (meta.schema_version >= 1).
 */
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import type {
  CompetitiveSessionType,
  SeasonCompetitiveSession,
  SeasonOverviewDataset,
  SeasonSessionResultInput,
  SessionBundle,
  SessionDriver,
  SessionGridRow,
  SessionLap,
  SessionMeta,
  SessionPit,
  SessionRaceControl,
  SessionResultRow,
  SessionStint,
  SessionWeather,
} from "../engine/weekendTypes";

export const MIN_SESSIONS_SCHEMA_VERSION = 1;

export class SessionsSchemaError extends Error {
  constructor(found: string | null, required = MIN_SESSIONS_SCHEMA_VERSION) {
    super(
      `f1gstats-sessions.sqlite has meta.schema_version ${found ?? "missing"}, but ${required} or newer is required. Re-run fetch_sessions.py.`,
    );
    this.name = "SessionsSchemaError";
  }
}

export interface SessionsIndex {
  schemaVersion: number;
  lastFetchedAt: string | null;
  seasons: number[];
  sessions: SessionMeta[];
}

interface SessionMetaRow {
  session_key: number;
  season: number;
  round: number;
  race_name: string;
  circuit_id: string | null;
  circuit_name: string | null;
  circuit_short_name: string | null;
  location: string | null;
  country_name: string | null;
  meeting_key: number;
  session_type: string;
  session_name: string;
  date_start: string;
  date_end: string | null;
  is_final: number;
  fetched_at: string;
}

function mapSessionMeta(r: SessionMetaRow): SessionMeta {
  return {
    sessionKey: r.session_key,
    season: r.season,
    round: r.round,
    raceName: r.race_name,
    circuitId: r.circuit_id,
    circuitName: r.circuit_name,
    circuitShortName: r.circuit_short_name,
    location: r.location,
    countryName: r.country_name,
    meetingKey: r.meeting_key,
    sessionType: r.session_type,
    sessionName: r.session_name,
    dateStart: r.date_start,
    dateEnd: r.date_end,
    isFinal: r.is_final === 1,
    fetchedAt: r.fetched_at,
  };
}

function readMetaValue(db: Database, key: string): string | null {
  const tableExists =
    db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").get() !== null;
  if (!tableExists) return null;
  const row = db.query<{ value: string | null }, [string]>("SELECT value FROM meta WHERE key = ?").get(key);
  return row?.value ?? null;
}

function assertSchemaVersion(db: Database): number {
  const raw = readMetaValue(db, "schema_version");
  const num = raw !== null ? Number(raw) : NaN;
  if (!Number.isFinite(num) || num < MIN_SESSIONS_SCHEMA_VERSION) {
    throw new SessionsSchemaError(raw);
  }
  return num;
}

function openReadOnly(dbPath: string): Database {
  if (!existsSync(dbPath)) {
    throw new Error(`Sessions database not found: ${dbPath}`);
  }
  return new Database(dbPath, { readonly: true });
}

export function hasSessionsDb(dbPath: string): boolean {
  return existsSync(dbPath);
}

export function loadSessionsIndex(dbPath: string, season?: number): SessionsIndex {
  const db = openReadOnly(dbPath);
  try {
    const schemaVersion = assertSchemaVersion(db);
    const lastFetchedAt = readMetaValue(db, "last_fetched_at");
    const seasonRows = db
      .query<{ season: number }, []>("SELECT DISTINCT season FROM session_index ORDER BY season DESC")
      .all();
    const seasons = seasonRows.map((r) => r.season);

    const rows =
      season !== undefined
        ? db
            .query<SessionMetaRow, [number]>(
              `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                      location, country_name, meeting_key, session_type, session_name,
                      date_start, date_end, is_final, fetched_at
               FROM session_index WHERE season = ? ORDER BY season, round, date_start`,
            )
            .all(season)
        : db
            .query<SessionMetaRow, []>(
              `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                      location, country_name, meeting_key, session_type, session_name,
                      date_start, date_end, is_final, fetched_at
               FROM session_index ORDER BY season, round, date_start`,
            )
            .all();

    return {
      schemaVersion,
      lastFetchedAt,
      seasons,
      sessions: rows.map(mapSessionMeta),
    };
  } finally {
    db.close();
  }
}

export function loadSessionMeta(dbPath: string, sessionKey: number): SessionMeta | null {
  const db = openReadOnly(dbPath);
  try {
    assertSchemaVersion(db);
    const row = db
      .query<SessionMetaRow, [number]>(
        `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                location, country_name, meeting_key, session_type, session_name,
                date_start, date_end, is_final, fetched_at
         FROM session_index WHERE session_key = ?`,
      )
      .get(sessionKey);
    return row ? mapSessionMeta(row) : null;
  } finally {
    db.close();
  }
}

export function loadSessionBundle(dbPath: string, sessionKey: number): SessionBundle | null {
  const db = openReadOnly(dbPath);
  try {
    assertSchemaVersion(db);
    const metaRow = db
      .query<SessionMetaRow, [number]>(
        `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                location, country_name, meeting_key, session_type, session_name,
                date_start, date_end, is_final, fetched_at
         FROM session_index WHERE session_key = ?`,
      )
      .get(sessionKey);
    if (!metaRow) return null;

    const drivers = db
      .query<
        {
          driver_number: number;
          driver_abbr: string;
          full_name: string | null;
          team_name: string | null;
          team_colour: string | null;
          country_code: string | null;
        },
        [number]
      >(
        `SELECT driver_number, driver_abbr, full_name, team_name, team_colour, country_code
         FROM drivers WHERE session_key = ? ORDER BY driver_number`,
      )
      .all(sessionKey)
      .map<SessionDriver>((d) => ({
        driverNumber: d.driver_number,
        driverAbbr: d.driver_abbr,
        fullName: d.full_name,
        teamName: d.team_name,
        teamColour: d.team_colour,
        countryCode: d.country_code,
      }));

    const laps = db
      .query<
        {
          driver_number: number;
          lap_number: number;
          date_start: string | null;
          lap_duration: number | null;
          duration_sector_1: number | null;
          duration_sector_2: number | null;
          duration_sector_3: number | null;
          is_pit_out_lap: number;
          i1_speed: number | null;
          i2_speed: number | null;
          st_speed: number | null;
        },
        [number]
      >(
        `SELECT driver_number, lap_number, date_start, lap_duration,
                duration_sector_1, duration_sector_2, duration_sector_3,
                is_pit_out_lap, i1_speed, i2_speed, st_speed
         FROM laps WHERE session_key = ? ORDER BY driver_number, lap_number`,
      )
      .all(sessionKey)
      .map<SessionLap>((l) => ({
        driverNumber: l.driver_number,
        lapNumber: l.lap_number,
        dateStart: l.date_start,
        lapDuration: l.lap_duration,
        durationSector1: l.duration_sector_1,
        durationSector2: l.duration_sector_2,
        durationSector3: l.duration_sector_3,
        isPitOutLap: l.is_pit_out_lap === 1,
        i1Speed: l.i1_speed,
        i2Speed: l.i2_speed,
        stSpeed: l.st_speed,
      }));

    const stints = db
      .query<
        {
          driver_number: number;
          stint_number: number;
          compound: string | null;
          lap_start: number;
          lap_end: number;
          tyre_age_at_start: number | null;
        },
        [number]
      >(
        `SELECT driver_number, stint_number, compound, lap_start, lap_end, tyre_age_at_start
         FROM stints WHERE session_key = ? ORDER BY driver_number, stint_number`,
      )
      .all(sessionKey)
      .map<SessionStint>((s) => ({
        driverNumber: s.driver_number,
        stintNumber: s.stint_number,
        compound: s.compound,
        lapStart: s.lap_start,
        lapEnd: s.lap_end,
        tyreAgeAtStart: s.tyre_age_at_start,
      }));

    const pits = db
      .query<
        {
          driver_number: number;
          lap_number: number;
          date: string | null;
          lane_duration: number | null;
          stop_duration: number | null;
        },
        [number]
      >(
        `SELECT driver_number, lap_number, date, lane_duration, stop_duration
         FROM pits WHERE session_key = ? ORDER BY driver_number, lap_number`,
      )
      .all(sessionKey)
      .map<SessionPit>((p) => ({
        driverNumber: p.driver_number,
        lapNumber: p.lap_number,
        date: p.date,
        laneDuration: p.lane_duration,
        stopDuration: p.stop_duration,
      }));

    const weather = db
      .query<
        {
          date: string;
          air_temperature: number | null;
          track_temperature: number | null;
          humidity: number | null;
          pressure: number | null;
          rainfall: number | null;
          wind_direction: number | null;
          wind_speed: number | null;
        },
        [number]
      >(
        `SELECT date, air_temperature, track_temperature, humidity, pressure, rainfall, wind_direction, wind_speed
         FROM weather WHERE session_key = ? ORDER BY date`,
      )
      .all(sessionKey)
      .map<SessionWeather>((w) => ({
        date: w.date,
        airTemperature: w.air_temperature,
        trackTemperature: w.track_temperature,
        humidity: w.humidity,
        pressure: w.pressure,
        rainfall: w.rainfall === null ? null : w.rainfall === 1,
        windDirection: w.wind_direction,
        windSpeed: w.wind_speed,
      }));

    const raceControl = db
      .query<
        {
          date: string | null;
          lap_number: number | null;
          driver_number: number | null;
          category: string | null;
          flag: string | null;
          scope: string | null;
          sector: number | null;
          qualifying_phase: number | null;
          message: string | null;
        },
        [number]
      >(
        `SELECT date, lap_number, driver_number, category, flag, scope, sector, qualifying_phase, message
         FROM race_control WHERE session_key = ? ORDER BY date, id`,
      )
      .all(sessionKey)
      .map<SessionRaceControl>((rc) => ({
        date: rc.date,
        lapNumber: rc.lap_number,
        driverNumber: rc.driver_number,
        category: rc.category,
        flag: rc.flag,
        scope: rc.scope,
        sector: rc.sector,
        qualifyingPhase: rc.qualifying_phase,
        message: rc.message,
      }));

    const results = db
      .query<
        {
          driver_number: number;
          position: number | null;
          number_of_laps: number | null;
          points: number | null;
          dnf: number;
          dns: number;
          dsq: number;
          duration_sec: number | null;
          gap_to_leader: string | null;
          q1_sec: number | null;
          q2_sec: number | null;
          q3_sec: number | null;
        },
        [number]
      >(
        `SELECT driver_number, position, number_of_laps, points, dnf, dns, dsq,
                duration_sec, gap_to_leader, q1_sec, q2_sec, q3_sec
         FROM session_results WHERE session_key = ? ORDER BY COALESCE(position, 999), driver_number`,
      )
      .all(sessionKey)
      .map<SessionResultRow>((r) => ({
        driverNumber: r.driver_number,
        position: r.position,
        numberOfLaps: r.number_of_laps,
        points: r.points,
        dnf: r.dnf === 1,
        dns: r.dns === 1,
        dsq: r.dsq === 1,
        durationSec: r.duration_sec,
        gapToLeader: r.gap_to_leader,
        q1Sec: r.q1_sec,
        q2Sec: r.q2_sec,
        q3Sec: r.q3_sec,
      }));

    const startingGrid = db
      .query<{ driver_number: number; position: number; lap_duration: number | null }, [number]>(
        `SELECT driver_number, position, lap_duration
         FROM starting_grid WHERE session_key = ? ORDER BY position`,
      )
      .all(sessionKey)
      .map<SessionGridRow>((g) => ({
        driverNumber: g.driver_number,
        position: g.position,
        lapDuration: g.lap_duration,
      }));

    return {
      session: mapSessionMeta(metaRow),
      drivers,
      laps,
      stints,
      pits,
      weather,
      raceControl,
      results,
      startingGrid,
    };
  } finally {
    db.close();
  }
}

export function loadRoundPracticeBundles(dbPath: string, season: number, round: number): SessionBundle[] {
  const db = openReadOnly(dbPath);
  let keys: number[] = [];
  try {
    assertSchemaVersion(db);
    const rows = db
      .query<{ session_key: number }, [number, number]>(
        `SELECT session_key FROM session_index
         WHERE season = ? AND round = ? AND session_type IN ('FP1', 'FP2', 'FP3')
         ORDER BY date_start`,
      )
      .all(season, round);
    keys = rows.map((r) => r.session_key);
  } finally {
    db.close();
  }
  const bundles: SessionBundle[] = [];
  for (const key of keys) {
    const b = loadSessionBundle(dbPath, key);
    if (b) bundles.push(b);
  }
  return bundles;
}

export function findReferenceRaceSession(
  dbPath: string,
  circuitId: string | null,
  targetSeason: number,
): { session: SessionMeta; isSameSeasonFallback: boolean } | null {
  if (!circuitId) return null;
  const db = openReadOnly(dbPath);
  try {
    assertSchemaVersion(db);
    const prior = db
      .query<SessionMetaRow, [string, number]>(
        `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                location, country_name, meeting_key, session_type, session_name,
                date_start, date_end, is_final, fetched_at
         FROM session_index
         WHERE circuit_id = ? AND session_type = 'Race' AND season < ? AND is_final = 1
         ORDER BY season DESC, date_start DESC LIMIT 1`,
      )
      .get(circuitId, targetSeason);
    if (prior) {
      return { session: mapSessionMeta(prior), isSameSeasonFallback: false };
    }
    const sameSeason = db
      .query<SessionMetaRow, [string, number]>(
        `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                location, country_name, meeting_key, session_type, session_name,
                date_start, date_end, is_final, fetched_at
         FROM session_index
         WHERE circuit_id = ? AND session_type = 'Race' AND season = ? AND is_final = 1
         ORDER BY date_start DESC LIMIT 1`,
      )
      .get(circuitId, targetSeason);
    if (sameSeason) {
      return { session: mapSessionMeta(sameSeason), isSameSeasonFallback: true };
    }
    return null;
  } finally {
    db.close();
  }
}

export function findRoundQualifyingSession(
  dbPath: string,
  season: number,
  round: number,
  raceSessionType: string,
): SessionMeta | null {
  const qualiType = raceSessionType === "Sprint" ? "Sprint Qualifying" : "Qualifying";
  const db = openReadOnly(dbPath);
  try {
    assertSchemaVersion(db);
    const row = db
      .query<SessionMetaRow, [number, number, string]>(
        `SELECT session_key, season, round, race_name, circuit_id, circuit_name, circuit_short_name,
                location, country_name, meeting_key, session_type, session_name,
                date_start, date_end, is_final, fetched_at
         FROM session_index
         WHERE season = ? AND round = ? AND session_type = ?
         ORDER BY date_start DESC LIMIT 1`,
      )
      .get(season, round, qualiType);
    return row ? mapSessionMeta(row) : null;
  } finally {
    db.close();
  }
}

/**
 * Lightweight season-level loader for H2H and Standings Trend.
 * Reads ONLY competitive sessions (`Qualifying`, `Sprint Qualifying`, `Race`, `Sprint`)
 * so FP1 rookie test drivers never enter H2H or standings tables.
 */
export function loadSeasonOverviewData(dbPath: string, season: number): SeasonOverviewDataset | null {
  const db = openReadOnly(dbPath);
  try {
    assertSchemaVersion(db);
    const sessionRows = db
      .query<
        {
          session_key: number;
          round: number;
          race_name: string;
          session_type: CompetitiveSessionType;
          date_start: string;
          is_final: number;
          fetched_at: string;
        },
        [number]
      >(
        `SELECT session_key, round, race_name, session_type, date_start, is_final, fetched_at
         FROM session_index
         WHERE season = ? AND session_type IN ('Qualifying', 'Sprint Qualifying', 'Race', 'Sprint')
         ORDER BY round, date_start`,
      )
      .all(season);

    if (sessionRows.length === 0) return null;

    const sessions: SeasonCompetitiveSession[] = sessionRows.map((s) => ({
      sessionKey: s.session_key,
      round: s.round,
      raceName: s.race_name,
      sessionType: s.session_type,
      dateStart: s.date_start,
      isFinal: s.is_final === 1,
      fetchedAt: s.fetched_at,
    }));

    const sessionByKey = new Map<number, SeasonCompetitiveSession>(
      sessions.map((s) => [s.sessionKey, s]),
    );

    // Driver metadata scoped strictly to competitive sessions.
    const driverRows = db
      .query<
        {
          session_key: number;
          driver_number: number;
          driver_abbr: string;
          full_name: string | null;
          team_name: string | null;
        },
        [number]
      >(
        `SELECT d.session_key, d.driver_number, d.driver_abbr, d.full_name, d.team_name
         FROM drivers d
         INNER JOIN session_index si ON si.session_key = d.session_key
         WHERE si.season = ? AND si.session_type IN ('Qualifying', 'Sprint Qualifying', 'Race', 'Sprint')`,
      )
      .all(season);

    const driverMap = new Map<
      string,
      { driverAbbr: string; fullName: string; teamName: string }
    >();
    const abbrBySessionDriver = new Map<string, string>();
    for (const d of driverRows) {
      const key = `${d.session_key}:${d.driver_number}`;
      const info = {
        driverAbbr: d.driver_abbr,
        fullName: d.full_name ?? d.driver_abbr,
        teamName: d.team_name ?? "",
      };
      driverMap.set(key, info);
      abbrBySessionDriver.set(key, d.driver_abbr);
    }

    // Starting grid lives on Qualifying / Sprint Qualifying session keys.
    const gridRows = db
      .query<
        {
          session_key: number;
          round: number;
          session_type: CompetitiveSessionType;
          driver_number: number;
          position: number;
        },
        [number]
      >(
        `SELECT sg.session_key, si.round, si.session_type, sg.driver_number, sg.position
         FROM starting_grid sg
         INNER JOIN session_index si ON si.session_key = sg.session_key
         WHERE si.season = ? AND si.session_type IN ('Qualifying', 'Sprint Qualifying')`,
      )
      .all(season);

    const gridByRoundRaceDriver = new Map<string, number>();
    for (const g of gridRows) {
      if (!Number.isInteger(g.position) || g.position <= 0) continue;
      const abbr = abbrBySessionDriver.get(`${g.session_key}:${g.driver_number}`);
      if (!abbr) continue;
      const targetKind = g.session_type === "Sprint Qualifying" ? "Sprint" : "Race";
      gridByRoundRaceDriver.set(`${g.round}:${targetKind}:${abbr}`, g.position);
    }

    // Competitive session results.
    const resultRows = db
      .query<
        {
          session_key: number;
          driver_number: number;
          position: number | null;
          points: number | null;
          dnf: number;
          dns: number;
          dsq: number;
          q1_sec: number | null;
          q2_sec: number | null;
          q3_sec: number | null;
        },
        [number]
      >(
        `SELECT sr.session_key, sr.driver_number, sr.position, sr.points,
                sr.dnf, sr.dns, sr.dsq, sr.q1_sec, sr.q2_sec, sr.q3_sec
         FROM session_results sr
         INNER JOIN session_index si ON si.session_key = sr.session_key
         WHERE si.season = ? AND si.session_type IN ('Qualifying', 'Sprint Qualifying', 'Race', 'Sprint')`,
      )
      .all(season);

    // Fallback qualifying order for grid when starting_grid has no row for a round/driver.
    const qualiPosFallback = new Map<string, number>();
    const missingQualiTimeKeys: { sessionKey: number; driverNumber: number }[] = [];

    for (const r of resultRows) {
      const sess = sessionByKey.get(r.session_key);
      if (!sess) continue;
      if (sess.sessionType === "Qualifying" || sess.sessionType === "Sprint Qualifying") {
        const abbr = abbrBySessionDriver.get(`${r.session_key}:${r.driver_number}`);
        if (abbr && r.position !== null && r.position > 0) {
          const targetKind = sess.sessionType === "Sprint Qualifying" ? "Sprint" : "Race";
          qualiPosFallback.set(`${sess.round}:${targetKind}:${abbr}`, r.position);
        }
        if (r.q1_sec === null && r.q2_sec === null && r.q3_sec === null) {
          missingQualiTimeKeys.push({ sessionKey: r.session_key, driverNumber: r.driver_number });
        }
      }
    }

    // Only touch `laps` for qualifying rows that lack official Q1/Q2/Q3 times.
    const bestLapByKey = new Map<string, number>();
    if (missingQualiTimeKeys.length > 0) {
      const stmt = db.query<{ best_sec: number | null }, [number, number]>(
        `SELECT MIN(lap_duration) AS best_sec
         FROM laps
         WHERE session_key = ? AND driver_number = ?
           AND is_pit_out_lap = 0 AND lap_duration IS NOT NULL AND lap_duration > 0`,
      );
      for (const pair of missingQualiTimeKeys) {
        const row = stmt.get(pair.sessionKey, pair.driverNumber);
        if (row?.best_sec !== null && row?.best_sec !== undefined && Number.isFinite(row.best_sec)) {
          bestLapByKey.set(`${pair.sessionKey}:${pair.driverNumber}`, row.best_sec);
        }
      }
    }

    const results: SeasonSessionResultInput[] = [];
    for (const r of resultRows) {
      const sess = sessionByKey.get(r.session_key);
      if (!sess) continue;
      const dKey = `${r.session_key}:${r.driver_number}`;
      const dInfo = driverMap.get(dKey);
      if (!dInfo) continue;

      let gridPosition: number | null = null;
      if (sess.sessionType === "Race" || sess.sessionType === "Sprint") {
        const gKey = `${sess.round}:${sess.sessionType}:${dInfo.driverAbbr}`;
        gridPosition = gridByRoundRaceDriver.get(gKey) ?? qualiPosFallback.get(gKey) ?? null;
      }

      results.push({
        sessionKey: r.session_key,
        round: sess.round,
        raceName: sess.raceName,
        sessionType: sess.sessionType,
        driverNumber: r.driver_number,
        driverAbbr: dInfo.driverAbbr,
        fullName: dInfo.fullName,
        teamName: dInfo.teamName,
        position: r.position,
        gridPosition,
        points: r.points ?? 0,
        dnf: r.dnf === 1,
        dns: r.dns === 1,
        dsq: r.dsq === 1,
        q1Sec: r.q1_sec,
        q2Sec: r.q2_sec,
        q3Sec: r.q3_sec,
        bestLapSec: bestLapByKey.get(dKey) ?? null,
      });
    }

    return { season, sessions, results };
  } finally {
    db.close();
  }
}
