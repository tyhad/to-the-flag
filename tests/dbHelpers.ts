/**
 * Test-only: builds a tiny F1GStats-shaped SQLite file (schema_version 2) in a temp dir.
 * Default season (4 rounds, 4 drivers, 2 teams):
 *   R1 (no sprint, completed)  R2 (sprint, completed)  R3 (no sprint, scheduled)  R4 (sprint, scheduled)
 *   Standings: AAA 57, BBB 41, CCC 39, DDD 12 (sum 149). DDD is absent from R2, so inactive.
 */
import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gpPoints, sprintPoints } from "../engine/points";
import type { SeasonState } from "../engine/types";
import { completeSeasonFrom, notStartedFrom } from "./helpers";

export interface SeedResult {
  round: number;
  session: "Race" | "Sprint";
  abbr: string;
  name: string;
  teamName: string | null;
  constructorId: string | null;
  position: number | null;
  points: number;
  /** default true; false writes is_classified = 0 (a DNF) */
  classified?: boolean;
  /** default position; can be set explicitly (including 0 for pit-lane start) */
  grid?: number | null;
}

export interface Seed {
  /** null = no schema_version key in meta */
  schemaVersion: number | null;
  season: number;
  schedule: { round: number; name: string; hasSprint: boolean; status: string }[];
  results: SeedResult[];
  /** null = the qualifying_results table does not exist */
  qualifying: { round: number; abbr: string; position: number | null }[] | null;
  /** undefined or null = the starting_grid table does not exist */
  startingGrid?: { round: number; relation?: string; abbr: string; position: number | null; source?: string | null }[] | null;
  /** undefined = the sessions table does not exist */
  sessions?: {
    round: number; raceName?: string; sessionType: string; startTimeUtc: string;
    circuitName?: string; countryFlag?: string; relation?: string | null;
  }[];
  /** null = computed from results */
  standings: { abbr: string; name: string; points: number }[] | null;
  health: { status: string; checkedAt: string }[];
}

const TEAM_NAMES: Record<string, string> = { alpha: "Alpha", beta: "Beta" };

export function sessionRows(
  round: number,
  session: "Race" | "Sprint",
  order: [abbr: string, constructorId: string][],
): SeedResult[] {
  return order.map(([abbr, constructorId], i) => ({
    round,
    session,
    abbr,
    name: `Driver ${abbr}`,
    teamName: TEAM_NAMES[constructorId] ?? constructorId,
    constructorId,
    position: i + 1,
    grid: i + 1,
    points: session === "Race" ? gpPoints(i + 1) : sprintPoints(i + 1),
    classified: true,
  }));
}

export function defaultSeed(): Seed {
  return {
    schemaVersion: 2,
    season: 2026,
    schedule: [
      { round: 1, name: "GP One", hasSprint: false, status: "completed" },
      { round: 2, name: "GP Two", hasSprint: true, status: "completed" },
      { round: 3, name: "GP Three", hasSprint: false, status: "scheduled" },
      { round: 4, name: "GP Four", hasSprint: true, status: "scheduled" },
    ],
    results: [
      ...sessionRows(1, "Race", [["AAA", "alpha"], ["BBB", "alpha"], ["CCC", "beta"], ["DDD", "beta"]]),
      ...sessionRows(2, "Sprint", [["BBB", "alpha"], ["AAA", "alpha"], ["CCC", "beta"]]),
      ...sessionRows(2, "Race", [["AAA", "alpha"], ["CCC", "beta"], ["BBB", "alpha"]]),
    ],
    qualifying: [
      { round: 1, abbr: "AAA", position: 1 },
      { round: 1, abbr: "BBB", position: 2 },
      { round: 1, abbr: "CCC", position: 3 },
      { round: 1, abbr: "DDD", position: 4 },
      { round: 2, abbr: "BBB", position: 1 },
      { round: 2, abbr: "AAA", position: 2 },
      { round: 2, abbr: "CCC", position: null }, // missing placement
    ],
    standings: null,
    health: [
      { status: "warn", checkedAt: "2026-03-01T10:00:00Z" },
      { status: "ok", checkedAt: "2026-03-08T10:00:00Z" },
    ],
  };
}

const FIXTURE_PATH = join(import.meta.dir, "fixtures", "season-2026-r16.json");

/**
 * The Round 16 snapshot (tests/fixtures/season-2026-r16.json) written out as a seed, so API tests can run on a
 * real-looking season (NOR, VER, TSU inactive, Round 17 next) without the live F1GStats file.
 */
export function fixtureSeed(): Seed {
  const f = JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as SeasonState;
  return seedFromState(f);
}

/** Any `SeasonState` (for example one from `completeSeasonFrom` or `notStartedFrom`) written out as a seed. */
export function seedFromState(f: SeasonState, standings: Seed["standings"] = null): Seed {
  const driverName = new Map(f.drivers.map((d) => [d.code, d.name]));
  const teamName = new Map(f.teams.map((t) => [t.id, t.name]));
  return {
    schemaVersion: 2,
    season: f.season,
    schedule: f.rounds.map((r) => ({ round: r.round, name: r.name, hasSprint: r.hasSprint, status: r.status })),
    results: f.results.map((r) => ({
      round: r.round,
      session: r.kind === "race" ? "Race" : "Sprint",
      abbr: r.driver,
      name: driverName.get(r.driver) ?? r.driver,
      teamName: teamName.get(r.team) ?? r.team,
      constructorId: r.team,
      position: r.position,
      grid: r.grid ?? r.position,
      points: r.points,
      // fixture rows written before Step 2 of Phase 3 have no flag; they count as classified
      classified: r.classified ?? true,
    })),
    qualifying: f.qualifying.map((q) => ({ round: q.round, abbr: q.driver, position: q.position })),
    standings,
    health: [{ status: f.health.status, checkedAt: f.health.checkedAt }],
  };
}

/** The Round 16 season played to the end (see `completeSeasonFrom`), as a database file. Returns the file path. */
export function buildCompleteDb(): string {
  return buildDb((seed) => Object.assign(seed, seedFromState(completeSeasonFrom(loadFixtureState()))));
}

/**
 * The Round 16 season before its first race, as a database file: no result, every round scheduled. The standings
 * list every driver at 0 points, as F1GStats does once it knows the entry list (`withStandings` false leaves it empty).
 */
export function buildNotStartedDb(withStandings = true): string {
  const state = notStartedFrom(loadFixtureState());
  const standings = withStandings ? state.drivers.map((d) => ({ abbr: d.code, name: d.name, points: 0 })) : [];
  return buildDb((seed) => Object.assign(seed, seedFromState(state, standings)));
}

function loadFixtureState(): SeasonState {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as SeasonState;
}

/** Like `buildDb`, but the database holds the Round 16 fixture season. Returns the file path. */
export function buildFixtureDb(mutate?: (seed: Seed) => void): string {
  return buildDb((seed) => {
    Object.assign(seed, fixtureSeed());
    mutate?.(seed);
  });
}

const dirs: string[] = [];

export function cleanupDbs(): void {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

/** Builds a database from the default seed, optionally changed by `mutate`. Returns the file path. */
export function buildDb(mutate?: (seed: Seed) => void, targetPath?: string): string {
  const seed = defaultSeed();
  mutate?.(seed);

  let path = targetPath;
  if (!path) {
    const dir = mkdtempSync(join(tmpdir(), "ttf-"));
    dirs.push(dir);
    path = join(dir, "f1gstats.sqlite");
  }
  const db = new Database(path, { create: true });

  db.run("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)");
  db.query("INSERT INTO meta (key, value) VALUES (?, ?)").run("season", String(seed.season));
  if (seed.schemaVersion !== null) {
    db.query("INSERT INTO meta (key, value) VALUES (?, ?)").run("schema_version", String(seed.schemaVersion));
  }

  db.run(`CREATE TABLE driver_standings (
    id INTEGER PRIMARY KEY, position INTEGER, driver_name TEXT, driver_abbr TEXT, team_name TEXT,
    points REAL, wins INTEGER, podiums INTEGER, dnf_dns INTEGER)`);
  db.run(`CREATE TABLE schedule_full (
    season INTEGER NOT NULL, round INTEGER NOT NULL, race_name TEXT, has_sprint INTEGER NOT NULL,
    race_start_utc TEXT, sprint_start_utc TEXT, status TEXT NOT NULL, PRIMARY KEY (season, round))`);
  db.run(`CREATE TABLE race_results (
    season INTEGER NOT NULL, round INTEGER NOT NULL, session TEXT NOT NULL, driver_abbr TEXT NOT NULL,
    driver_name TEXT, team_name TEXT, constructor_id TEXT, grid INTEGER, position INTEGER,
    position_text TEXT, points REAL NOT NULL, status TEXT, is_classified INTEGER NOT NULL,
    PRIMARY KEY (season, round, session, driver_abbr))`);
  db.run(`CREATE TABLE data_health (
    id INTEGER PRIMARY KEY AUTOINCREMENT, season INTEGER NOT NULL, checked_at TEXT NOT NULL,
    status TEXT NOT NULL, details_json TEXT NOT NULL)`);
  if (seed.qualifying !== null) {
    db.run(`CREATE TABLE qualifying_results (
      season INTEGER NOT NULL, round INTEGER NOT NULL, driver_abbr TEXT NOT NULL, position INTEGER,
      PRIMARY KEY (season, round, driver_abbr))`);
  }

  if (seed.startingGrid) {
    db.run(`CREATE TABLE starting_grid (
      id INTEGER PRIMARY KEY, round INTEGER, round_relation TEXT, position INTEGER, driver_name TEXT,
      driver_abbr TEXT, team_name TEXT, grid_source TEXT)`);
    for (const g of seed.startingGrid) {
      db.query(
        "INSERT INTO starting_grid (round, round_relation, position, driver_name, driver_abbr, team_name, grid_source) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(g.round, g.relation ?? "next", g.position, `Driver ${g.abbr}`, g.abbr, "Alpha", g.source === undefined ? "qualifying" : g.source);
    }
  }
  if (seed.sessions) {
    db.run(`CREATE TABLE sessions (
      id INTEGER PRIMARY KEY, round INTEGER, race_name TEXT, session_type TEXT,
      start_time_utc TEXT, circuit_name TEXT, country_flag TEXT, round_relation TEXT)`);
    for (const s of seed.sessions) {
      db.query(
        "INSERT INTO sessions (round, race_name, session_type, start_time_utc, circuit_name, country_flag, round_relation) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(s.round, s.raceName ?? `Round ${s.round}`, s.sessionType, s.startTimeUtc, s.circuitName ?? "", s.countryFlag ?? "", s.relation ?? null);
    }
  }

  for (const s of seed.schedule) {
    db.query(
      "INSERT INTO schedule_full (season, round, race_name, has_sprint, status) VALUES (?, ?, ?, ?, ?)",
    ).run(seed.season, s.round, s.name, s.hasSprint ? 1 : 0, s.status);
  }
  for (const r of seed.results) {
    db.query(
      `INSERT INTO race_results (season, round, session, driver_abbr, driver_name, team_name,
        constructor_id, grid, position, points, is_classified) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      seed.season, r.round, r.session, r.abbr, r.name, r.teamName, r.constructorId,
      r.grid !== undefined ? r.grid : r.position,
      r.position, r.points,
      r.classified === false ? 0 : 1,
    );
  }
  for (const q of seed.qualifying ?? []) {
    db.query("INSERT INTO qualifying_results (season, round, driver_abbr, position) VALUES (?, ?, ?, ?)").run(
      seed.season, q.round, q.abbr, q.position,
    );
  }
  for (const h of seed.health) {
    db.query("INSERT INTO data_health (season, checked_at, status, details_json) VALUES (?, ?, ?, '[]')").run(
      seed.season, h.checkedAt, h.status,
    );
  }

  let standings = seed.standings;
  if (standings === null) {
    const sums = new Map<string, { name: string; points: number }>();
    for (const r of seed.results) {
      const cur = sums.get(r.abbr) ?? { name: r.name, points: 0 };
      cur.points += r.points;
      sums.set(r.abbr, cur);
    }
    standings = [...sums.entries()].map(([abbr, v]) => ({ abbr, ...v }));
  }
  standings
    .slice()
    .sort((a, b) => b.points - a.points)
    .forEach((s, i) => {
      db.query(
        `INSERT INTO driver_standings (position, driver_name, driver_abbr, team_name, points, wins, podiums, dnf_dns)
         VALUES (?, ?, ?, 'x', ?, 0, 0, 0)`,
      ).run(i + 1, s.name, s.abbr, s.points);
    });

  db.close();
  return path;
}

export interface SessionsDbSeed {
  schemaVersion?: number | null;
  lastFetchedAt?: string;
  sessions?: {
    sessionKey: number;
    season: number;
    round: number;
    raceName: string;
    circuitId?: string | null;
    circuitName?: string | null;
    meetingKey?: number;
    sessionType: string;
    sessionName?: string;
    dateStart: string;
    dateEnd?: string | null;
    isFinal?: boolean;
    fetchedAt?: string;
  }[];
  drivers?: {
    sessionKey: number;
    season: number;
    driverNumber: number;
    driverAbbr: string;
    fullName?: string | null;
    teamName?: string | null;
    teamColour?: string | null;
  }[];
  laps?: {
    sessionKey: number;
    season: number;
    driverNumber: number;
    lapNumber: number;
    dateStart?: string | null;
    lapDuration: number | null;
    s1?: number | null;
    s2?: number | null;
    s3?: number | null;
    isPitOutLap?: boolean;
  }[];
  stints?: {
    sessionKey: number;
    season: number;
    driverNumber: number;
    stintNumber: number;
    compound: string | null;
    lapStart: number;
    lapEnd: number;
    tyreAgeAtStart?: number | null;
  }[];
  pits?: {
    sessionKey: number;
    season: number;
    driverNumber: number;
    lapNumber: number;
    date?: string | null;
    laneDuration: number | null;
    stopDuration?: number | null;
  }[];
  weather?: {
    sessionKey: number;
    season: number;
    date: string;
    airTemperature?: number | null;
    trackTemperature?: number | null;
    humidity?: number | null;
    pressure?: number | null;
    rainfall?: boolean | null;
    windDirection?: number | null;
    windSpeed?: number | null;
  }[];
  raceControl?: {
    sessionKey: number;
    season: number;
    date?: string | null;
    lapNumber?: number | null;
    category?: string | null;
    flag?: string | null;
    qualifyingPhase?: number | null;
    message?: string | null;
  }[];
  results?: {
    sessionKey: number;
    season: number;
    driverNumber: number;
    position?: number | null;
    numberOfLaps?: number | null;
    points?: number | null;
    dnf?: boolean;
    dns?: boolean;
    dsq?: boolean;
    q1Sec?: number | null;
    q2Sec?: number | null;
    q3Sec?: number | null;
    durationSec?: number | null;
    gapToLeader?: string | null;
  }[];
  startingGrid?: {
    sessionKey: number;
    season: number;
    driverNumber: number;
    position: number;
    lapDuration?: number | null;
  }[];
}

export function buildSessionsDb(seed: SessionsDbSeed = {}): { dbPath: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "ttf-sessions-"));
  const dbPath = join(dir, "f1gstats-sessions.sqlite");
  const db = new Database(dbPath);
  db.run(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE session_index (
      session_key INTEGER PRIMARY KEY, season INTEGER NOT NULL, round INTEGER NOT NULL,
      race_name TEXT NOT NULL, circuit_id TEXT, circuit_name TEXT, circuit_short_name TEXT,
      location TEXT, country_name TEXT, meeting_key INTEGER NOT NULL,
      session_type TEXT NOT NULL, session_name TEXT NOT NULL,
      date_start TEXT NOT NULL, date_end TEXT, is_final INTEGER NOT NULL, fetched_at TEXT NOT NULL
    );
    CREATE TABLE drivers (
      session_key INTEGER NOT NULL, season INTEGER NOT NULL, driver_number INTEGER NOT NULL,
      driver_abbr TEXT NOT NULL, full_name TEXT, team_name TEXT, team_colour TEXT, country_code TEXT,
      PRIMARY KEY (session_key, driver_number)
    );
    CREATE TABLE laps (
      session_key INTEGER NOT NULL, season INTEGER NOT NULL, driver_number INTEGER NOT NULL,
      lap_number INTEGER NOT NULL, date_start TEXT, lap_duration REAL,
      duration_sector_1 REAL, duration_sector_2 REAL, duration_sector_3 REAL,
      is_pit_out_lap INTEGER NOT NULL, i1_speed REAL, i2_speed REAL, st_speed REAL,
      PRIMARY KEY (session_key, driver_number, lap_number)
    );
    CREATE TABLE stints (
      session_key INTEGER NOT NULL, season INTEGER NOT NULL, driver_number INTEGER NOT NULL,
      stint_number INTEGER NOT NULL, compound TEXT, lap_start INTEGER NOT NULL, lap_end INTEGER NOT NULL,
      tyre_age_at_start INTEGER, PRIMARY KEY (session_key, driver_number, stint_number)
    );
    CREATE TABLE pits (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_key INTEGER NOT NULL, season INTEGER NOT NULL,
      driver_number INTEGER NOT NULL, lap_number INTEGER NOT NULL, date TEXT,
      lane_duration REAL, stop_duration REAL
    );
    CREATE TABLE weather (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_key INTEGER NOT NULL, season INTEGER NOT NULL,
      date TEXT NOT NULL, air_temperature REAL, track_temperature REAL, humidity REAL,
      pressure REAL, rainfall INTEGER, wind_direction INTEGER, wind_speed REAL
    );
    CREATE TABLE race_control (
      id INTEGER PRIMARY KEY AUTOINCREMENT, session_key INTEGER NOT NULL, season INTEGER NOT NULL,
      date TEXT, lap_number INTEGER, driver_number INTEGER, category TEXT, flag TEXT,
      scope TEXT, sector INTEGER, qualifying_phase INTEGER, message TEXT
    );
    CREATE TABLE session_results (
      session_key INTEGER NOT NULL, season INTEGER NOT NULL, driver_number INTEGER NOT NULL,
      position INTEGER, number_of_laps INTEGER, points REAL, dnf INTEGER NOT NULL,
      dns INTEGER NOT NULL, dsq INTEGER NOT NULL, duration_sec REAL, gap_to_leader TEXT,
      q1_sec REAL, q2_sec REAL, q3_sec REAL, PRIMARY KEY (session_key, driver_number)
    );
    CREATE TABLE starting_grid (
      session_key INTEGER NOT NULL, season INTEGER NOT NULL, driver_number INTEGER NOT NULL,
      position INTEGER NOT NULL, lap_duration REAL, PRIMARY KEY (session_key, driver_number)
    );
  `);

  const sv = seed.schemaVersion === undefined ? 1 : seed.schemaVersion;
  if (sv !== null) {
    db.query("INSERT INTO meta (key, value) VALUES ('schema_version', ?)").run(String(sv));
  }
  db.query("INSERT INTO meta (key, value) VALUES ('last_fetched_at', ?)").run(
    seed.lastFetchedAt ?? "2026-12-21T00:00:00Z",
  );

  for (const s of seed.sessions ?? []) {
    db.query(
      `INSERT INTO session_index (session_key, season, round, race_name, circuit_id, circuit_name, meeting_key,
         session_type, session_name, date_start, date_end, is_final, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      s.sessionKey, s.season, s.round, s.raceName, s.circuitId ?? null, s.circuitName ?? null,
      s.meetingKey ?? 1000, s.sessionType, s.sessionName ?? s.sessionType,
      s.dateStart, s.dateEnd ?? null, s.isFinal === false ? 0 : 1, s.fetchedAt ?? "2026-12-21T00:00:00Z",
    );
  }
  for (const d of seed.drivers ?? []) {
    db.query(
      `INSERT INTO drivers (session_key, season, driver_number, driver_abbr, full_name, team_name, team_colour)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(d.sessionKey, d.season, d.driverNumber, d.driverAbbr, d.fullName ?? d.driverAbbr, d.teamName ?? "Team", d.teamColour ?? null);
  }
  for (const l of seed.laps ?? []) {
    db.query(
      `INSERT INTO laps (session_key, season, driver_number, lap_number, date_start, lap_duration,
         duration_sector_1, duration_sector_2, duration_sector_3, is_pit_out_lap)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      l.sessionKey, l.season, l.driverNumber, l.lapNumber, l.dateStart ?? null, l.lapDuration,
      l.s1 ?? null, l.s2 ?? null, l.s3 ?? null, l.isPitOutLap ? 1 : 0,
    );
  }
  for (const st of seed.stints ?? []) {
    db.query(
      `INSERT INTO stints (session_key, season, driver_number, stint_number, compound, lap_start, lap_end, tyre_age_at_start)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(st.sessionKey, st.season, st.driverNumber, st.stintNumber, st.compound, st.lapStart, st.lapEnd, st.tyreAgeAtStart ?? 0);
  }
  for (const p of seed.pits ?? []) {
    db.query(
      `INSERT INTO pits (session_key, season, driver_number, lap_number, date, lane_duration, stop_duration)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(p.sessionKey, p.season, p.driverNumber, p.lapNumber, p.date ?? null, p.laneDuration, p.stopDuration ?? null);
  }
  for (const w of seed.weather ?? []) {
    db.query(
      `INSERT INTO weather (session_key, season, date, air_temperature, track_temperature, humidity, pressure, rainfall, wind_direction, wind_speed)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      w.sessionKey,
      w.season,
      w.date,
      w.airTemperature ?? null,
      w.trackTemperature ?? null,
      w.humidity ?? null,
      w.pressure ?? null,
      w.rainfall === null || w.rainfall === undefined ? null : w.rainfall ? 1 : 0,
      w.windDirection ?? null,
      w.windSpeed ?? null,
    );
  }
  for (const rc of seed.raceControl ?? []) {
    db.query(
      `INSERT INTO race_control (session_key, season, date, lap_number, category, flag, qualifying_phase, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(rc.sessionKey, rc.season, rc.date ?? null, rc.lapNumber ?? null, rc.category ?? null, rc.flag ?? null, rc.qualifyingPhase ?? null, rc.message ?? null);
  }
  for (const r of seed.results ?? []) {
    db.query(
      `INSERT INTO session_results (session_key, season, driver_number, position, number_of_laps, points, dnf, dns, dsq, duration_sec, gap_to_leader, q1_sec, q2_sec, q3_sec)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      r.sessionKey,
      r.season,
      r.driverNumber,
      r.position ?? null,
      r.numberOfLaps ?? null,
      r.points ?? 0,
      r.dnf ? 1 : 0,
      r.dns ? 1 : 0,
      r.dsq ? 1 : 0,
      r.durationSec ?? null,
      r.gapToLeader ?? null,
      r.q1Sec ?? null,
      r.q2Sec ?? null,
      r.q3Sec ?? null,
    );
  }
  for (const g of seed.startingGrid ?? []) {
    db.query(
      `INSERT INTO starting_grid (session_key, season, driver_number, position, lap_duration)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(g.sessionKey, g.season, g.driverNumber, g.position, g.lapDuration ?? null);
  }
  db.close();

  return {
    dbPath,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Windows lock guard
      }
    },
  };
}
