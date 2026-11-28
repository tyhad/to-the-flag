/**
 * Read-only loader for f1gstats.sqlite -> SeasonState.
 * One of the only places (with scripts/) that may touch the database or the file system.
 * Never writes to the database. See docs/PHASE_1.md decisions a, c, d, e.
 */
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import type { QualiRow, ResultRow, RoundInfo, SeasonState, UpcomingGrid, WeekendSession } from "../engine/types";

export const MIN_SCHEMA_VERSION = 2;
const POINTS_EPSILON = 1e-6;

export class SchemaVersionError extends Error {
  constructor(
    readonly found: number,
    readonly required: number = MIN_SCHEMA_VERSION,
  ) {
    super(`f1gstats.sqlite has meta.schema_version ${found}, but ${required} or newer is required. Re-run F1GStats.`);
    this.name = "SchemaVersionError";
  }
}

export class DataInconsistentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataInconsistentError";
  }
}

interface ScheduleDb { round: number; race_name: string | null; has_sprint: number; status: string }
interface ResultDb {
  round: number; session: string; driver_abbr: string; driver_name: string | null;
  team_name: string | null; constructor_id: string | null; position: number | null; points: number;
  is_classified: number; grid: number | null;
}
interface StandingDb { driver_abbr: string; driver_name: string | null; points: number }
interface QualiDb { round: number; driver_abbr: string; position: number | null }
interface GridDb { round: number; driver_abbr: string | null; position: number | null; grid_source: string | null }
interface SessionDb {
  round: number; race_name: string | null; session_type: string | null; start_time_utc: string | null;
  circuit_name: string | null; country_flag: string | null; round_relation: string | null;
}
interface HealthDb { status: string; checked_at: string }

function tableExists(db: Database, name: string): boolean {
  return db.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== null;
}

function readSchemaVersion(db: Database): number {
  if (!tableExists(db, "meta")) return 1; // implicit version 1, before Phase 0
  const row = db.query<{ value: string | null }, []>("SELECT value FROM meta WHERE key = 'schema_version'").get();
  const version = Number(row?.value);
  return row?.value != null && Number.isFinite(version) ? version : 1;
}

function readMeta(db: Database, key: string): string | null {
  return db.query<{ value: string | null }, [string]>("SELECT value FROM meta WHERE key = ?").get(key)?.value ?? null;
}

function buildGridMap(entries: readonly { driver: string; position: number }[]): Record<string, number> | undefined {
  if (entries.length < 2) return undefined;
  const grid: Record<string, number> = {};
  for (const e of entries) {
    if (grid[e.driver] !== undefined) return undefined;
    grid[e.driver] = e.position === 0 ? entries.length : e.position;
  }
  return grid;
}

/**
 * The real starting grid of the next race (Phase 4, Step 8), from `starting_grid` (kept for the previous, current and
 * next round), with a fallback to `qualifying_results` when `starting_grid` has no usable grid for that round.
 * Only rows of the next scheduled round count, whatever their `round_relation`. A grid that cannot be trusted
 * (fewer than two drivers, or a driver twice) is left out: it is an optional signal and must not break the season.
 * A position of 0 (pit lane) becomes the field size, as in `race_results`.
 */
function readUpcomingGrid(
  db: Database,
  rounds: RoundInfo[],
  qualifying: readonly QualiRow[],
): UpcomingGrid | undefined {
  const next = rounds.filter((r) => r.status === "scheduled").reduce<number | null>((m, r) => (m === null || r.round < m ? r.round : m), null);
  if (next === null) return undefined;

  if (tableExists(db, "starting_grid")) {
    const rows = db
      .query<GridDb, [number]>("SELECT round, driver_abbr, position, grid_source FROM starting_grid WHERE round = ? ORDER BY position")
      .all(next)
      .filter((r): r is GridDb & { driver_abbr: string; position: number } =>
        Boolean(r.driver_abbr) && r.position != null && Number.isInteger(r.position) && r.position >= 0,
      );
    const grid = buildGridMap(rows.map((r) => ({ driver: r.driver_abbr, position: r.position })));
    if (grid) {
      const sources = [...new Set(rows.map((r) => r.grid_source?.trim()).filter((x): x is string => !!x))].sort();
      return { round: next, grid, source: sources.length > 0 ? sources.join(", ") : "unknown" };
    }
  }

  const qualiRows = qualifying.filter(
    (q) => q.round === next && Boolean(q.driver) && Number.isInteger(q.position) && q.position >= 1,
  );
  const qualiGrid = buildGridMap(qualiRows);
  return qualiGrid ? { round: next, grid: qualiGrid, source: "qualifying" } : undefined;
}

export function loadSeason(dbPath: string): SeasonState {
  if (!existsSync(dbPath)) {
    throw new Error(`Database file not found: ${dbPath} (set F1GSTATS_DB or pass the path)`);
  }
  const db = new Database(dbPath, { readonly: true });
  try {
    return readSeason(db);
  } finally {
    db.close();
  }
}

function readSeason(db: Database): SeasonState {
  const version = readSchemaVersion(db);
  if (version < MIN_SCHEMA_VERSION) throw new SchemaVersionError(version);

  const season = Number(readMeta(db, "season"));
  if (!Number.isInteger(season)) throw new DataInconsistentError("meta.season is missing or not an integer");

  // Calendar
  const scheduleRows = db
    .query<ScheduleDb, [number]>(
      "SELECT round, race_name, has_sprint, status FROM schedule_full WHERE season = ? ORDER BY round",
    )
    .all(season);
  if (scheduleRows.length === 0) throw new DataInconsistentError(`schedule_full has no rows for season ${season}`);
  const rounds: RoundInfo[] = scheduleRows.map((r) => {
    if (r.status !== "completed" && r.status !== "scheduled") {
      throw new DataInconsistentError(`schedule_full round ${r.round}: unknown status "${r.status}"`);
    }
    return {
      round: r.round,
      name: r.race_name ?? `Round ${r.round}`,
      hasSprint: r.has_sprint !== 0,
      status: r.status,
    };
  });
  const roundNumbers = new Set(rounds.map((r) => r.round));
  const asOfRound = Math.max(0, ...rounds.filter((r) => r.status === "completed").map((r) => r.round));

  // Results (decision d: team = constructor_id)
  const resultRows = db
    .query<ResultDb, [number]>(
      `SELECT round, session, driver_abbr, driver_name, team_name, constructor_id, position, points, is_classified, grid
       FROM race_results WHERE season = ? ORDER BY round, session, position`,
    )
    .all(season);
  const sessionSizes = new Map<string, number>();
  for (const r of resultRows) {
    const key = `${r.round}:${r.session}`;
    sessionSizes.set(key, (sessionSizes.get(key) ?? 0) + 1);
  }
  const results: ResultRow[] = [];
  const driverNames = new Map<string, string>();
  const teamNames = new Map<string, string>();
  for (const r of resultRows) {
    const where = `race_results round ${r.round} ${r.session} ${r.driver_abbr}`;
    if (r.session !== "Race" && r.session !== "Sprint") {
      throw new DataInconsistentError(`${where}: unknown session "${r.session}"`);
    }
    if (!roundNumbers.has(r.round)) {
      throw new DataInconsistentError(`${where}: round ${r.round} is not in schedule_full`);
    }
    if (r.position == null) throw new DataInconsistentError(`${where}: position is null`);
    if (!r.constructor_id) throw new DataInconsistentError(`${where}: constructor_id is empty`);
    if (r.grid == null) throw new DataInconsistentError(`${where}: grid is null`);
    const fieldSize = sessionSizes.get(`${r.round}:${r.session}`) ?? 0;
    results.push({
      round: r.round,
      kind: r.session === "Race" ? "race" : "sprint",
      driver: r.driver_abbr,
      team: r.constructor_id,
      position: r.position,
      grid: r.grid === 0 ? fieldSize : r.grid,
      points: r.points,
      classified: r.is_classified !== 0,
    });
    if (r.driver_name) driverNames.set(r.driver_abbr, r.driver_name);
    teamNames.set(r.constructor_id, r.team_name || r.constructor_id);
  }

  // Decision e: a completed round must have every session
  const have = new Set(results.map((r) => `${r.round}:${r.kind}`));
  for (const round of rounds) {
    if (round.status !== "completed") continue;
    const missing = [`${round.round}:race`, ...(round.hasSprint ? [`${round.round}:sprint`] : [])].filter(
      (key) => !have.has(key),
    );
    if (missing.length > 0) {
      throw new DataInconsistentError(
        `Round ${round.round} is completed but has no results for: ${missing.join(", ")}`,
      );
    }
  }

  // Decision c: points from results must equal driver_standings
  const standings = db
    .query<StandingDb, []>("SELECT driver_abbr, driver_name, points FROM driver_standings")
    .all();
  const sums = new Map<string, number>();
  for (const r of results) sums.set(r.driver, (sums.get(r.driver) ?? 0) + r.points);
  const standingPoints = new Map(standings.map((s) => [s.driver_abbr, s.points]));
  const mismatches: string[] = [];
  for (const [code, pts] of standingPoints) {
    const sum = sums.get(code) ?? 0;
    if (Math.abs(sum - pts) > POINTS_EPSILON) mismatches.push(`${code} (standings ${pts}, results ${sum})`);
  }
  for (const [code, sum] of sums) {
    if (!standingPoints.has(code) && Math.abs(sum) > POINTS_EPSILON) {
      mismatches.push(`${code} (not in standings, results ${sum})`);
    }
  }
  if (mismatches.length > 0) {
    const shown = mismatches.slice(0, 5).join("; ");
    const more = mismatches.length > 5 ? ` and ${mismatches.length - 5} more` : "";
    throw new DataInconsistentError(`driver_standings points differ from race_results for: ${shown}${more}`);
  }

  // Qualifying (optional table). A missing position means no placement that round.
  const qualifying: QualiRow[] = tableExists(db, "qualifying_results")
    ? db
        .query<QualiDb, [number]>(
          "SELECT round, driver_abbr, position FROM qualifying_results WHERE season = ? ORDER BY round, position",
        )
        .all(season)
        .flatMap((q) => (q.position == null ? [] : [{ round: q.round, driver: q.driver_abbr, position: q.position }]))
    : [];

  // Drivers (decision a) and teams
  for (const s of standings) if (s.driver_name) driverNames.set(s.driver_abbr, s.driver_name);
  const activeCodes = new Set(results.filter((r) => r.round === asOfRound).map((r) => r.driver));
  // Before the first race nobody has a result to be "present" in, so every driver the data lists is racing (D60).
  const seasonStarted = asOfRound > 0;
  const codes = new Set<string>([...standingPoints.keys(), ...sums.keys()]);
  const drivers = [...codes]
    .sort()
    .map((code) => ({ code, name: driverNames.get(code) ?? code, active: seasonStarted ? activeCodes.has(code) : true }));
  const teams = [...teamNames.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([id, name]) => ({ id, name }));

  // Health: latest row
  const healthRow = db
    .query<HealthDb, [number]>("SELECT status, checked_at FROM data_health WHERE season = ? ORDER BY id DESC LIMIT 1")
    .get(season);
  if (!healthRow) throw new DataInconsistentError(`data_health has no row for season ${season}`);
  if (healthRow.status !== "ok" && healthRow.status !== "warn" && healthRow.status !== "fail") {
    throw new DataInconsistentError(`data_health: unknown status "${healthRow.status}"`);
  }

  const upcomingGrid = readUpcomingGrid(db, rounds, qualifying);
  const weekendSessions = readWeekendSessions(db);
  return {
    season,
    asOfRound,
    rounds,
    results,
    qualifying,
    drivers,
    teams,
    health: { status: healthRow.status, checkedAt: healthRow.checked_at },
    schemaVersion: version,
    ...(upcomingGrid ? { upcomingGrid } : {}),
    ...(weekendSessions ? { weekendSessions } : {}),
  };
}

function readWeekendSessions(db: Database): WeekendSession[] | undefined {
  if (!tableExists(db, "sessions")) return undefined;
  const rows = db
    .query<SessionDb, []>(
      "SELECT round, race_name, session_type, start_time_utc, circuit_name, country_flag, round_relation FROM sessions ORDER BY round, start_time_utc",
    )
    .all()
    .filter((r) => r.session_type && r.start_time_utc);
  if (rows.length === 0) return undefined;
  return rows.map((r) => ({
    round: r.round,
    raceName: r.race_name ?? `Round ${r.round}`,
    sessionType: r.session_type!,
    startTimeUtc: r.start_time_utc!,
    circuitName: r.circuit_name ?? "",
    countryFlag: r.country_flag ?? "",
    relation: r.round_relation ?? null,
  }));
}
