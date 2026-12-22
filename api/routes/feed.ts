/**
 * Elysia routes for flat JSON overlay feed (/api/feed/*).
 * Served to LiveOverlay Studio or streaming tools.
 */
import { Elysia } from "elysia";
import { gridFromOrder } from "../../engine/grid";
import { computeOdds, type OddsResult } from "../../engine/odds";
import { activeDrivers } from "../../engine/sessions";
import { forecastRace, type OddsParams, type RaceForecast } from "../../engine/simulate";
import type { SeasonState } from "../../engine/types";
import { computeDriverStandings, computeConstructorStandings } from "../../engine/standings";
import { bestPositions, driverPositionEntries, teamPositionEntries } from "../../engine/positions";
import { driverStatus } from "../../engine/status";
import { solveWdc } from "../../engine/solver";
import { solveWcc } from "../../engine/teamSolver";
import { teamStatus } from "../../engine/teamStatus";
import type { ScenarioDatabase } from "../db";
import { buildForecastFeedPayload, buildGridFeedPayload, feedMeta, unavailableFeed } from "../gridFeed";
import { OddsCache, buildOddsPayload, oddsCacheKey } from "../oddsFeed";
import type { LoadedSeasonData, SeasonLoader } from "../seasonLoader";

function flattenTopN(prefix: string, items: any[], n = 10): Record<string, any> {
  const result: Record<string, any> = {};
  for (let i = 1; i <= n; i++) {
    const item = items[i - 1];
    if (item && typeof item === "object") {
      for (const [key, val] of Object.entries(item)) {
        if (typeof val === "string" || typeof val === "number" || typeof val === "boolean" || val === null) {
          result[`top${i}_${prefix}${key}`] = val;
        }
      }
    } else {
      result[`top${i}_${prefix}driver`] = "";
      result[`top${i}_${prefix}team`] = "";
      result[`top${i}_${prefix}name`] = "";
      result[`top${i}_${prefix}points`] = 0;
      result[`top${i}_${prefix}rank`] = i;
    }
  }
  return result;
}

/**
 * `top1_best` .. `top10_best`: the short names for the best place of places 1 to 10 (the same numbers as
 * `top{n}_best_position`), for easy field picking in an overlay. A place with no entry is 0, never missing.
 */
function flattenBest(rows: readonly { best_position: number }[], n = 10): Record<string, number> {
  const result: Record<string, number> = {};
  for (let i = 1; i <= n; i++) {
    const best = rows[i - 1]?.best_position ?? 0;
    result[`top${i}_best`] = best;
    result[`top${i}_best_position`] = best;
  }
  return result;
}

/** One row of /api/feed/team-status. Snake_case keys, as the odds feed uses. */
interface TeamStatusFeedRow {
  rank: number;
  team: string;
  name: string;
  points: number;
  status: string;
  max_possible: number;
  gap_to_leader: number;
  points_to_clinch: number | null;
  /** the highest place still possible on points alone (D43); 1 means the team can still win the title */
  best_position: number;
}

/** top1_* .. top10_* for the team status rows. A place with no team is empty ("", 0, null), never missing. */
function flattenTeamStatus(rows: TeamStatusFeedRow[], n = 10): Record<string, string | number | null> {
  const result: Record<string, string | number | null> = {};
  for (let i = 1; i <= n; i++) {
    const row: TeamStatusFeedRow = rows[i - 1] ?? {
      rank: i, team: "", name: "", points: 0, status: "", max_possible: 0, gap_to_leader: 0, points_to_clinch: null,
      best_position: 0,
    };
    for (const [key, val] of Object.entries(row)) result[`top${i}_${key}`] = val;
    result[`top${i}_best`] = row.best_position;
  }
  return result;
}

function computeEtag(content: string): string {
  return `"${Bun.hash(content).toString(36)}"`;
}

export function createFeedRoutes(loader: SeasonLoader, db: ScenarioDatabase, oddsParams: Partial<OddsParams> = {}) {
  // Simulating takes a few hundred milliseconds, so each result is kept until the season file, the scenario or the
  // parameters change. The scenario's updated_at is its version.
  const oddsCache = new OddsCache<OddsResult>();
  // One race is much cheaper than a season, but polling an overlay should still not simulate on every request. The
  // season ETag already changes when the manual grid in use changes.
  const forecastCache = new OddsCache<RaceForecast>();

  // The team routes follow the active scenario. One that no longer fits the season (for example a locked session
  // has since been run) is ignored, so a live overlay keeps working (D26).
  const activeScenario = (state: SeasonState) => {
    const activeId = db.getActiveScenarioId();
    const stored = activeId ? db.getScenarioById(activeId, state) : null;
    return stored && stored.valid ? stored : null;
  };

  type FeedSet = { status?: number | string; headers: Record<string, string | number> };
  const HANDLED = Symbol("handled");
  const isHandled = (v: unknown): v is { [HANDLED]: true; body: unknown } =>
    Boolean(v && typeof v === "object" && HANDLED in v);
  const withSeason = (
    set: FeedSet,
    build: (data: LoadedSeasonData) => unknown,
  ) => {
    const seasonRes = loader.getSeason();
    if (!seasonRes.ok) {
      set.status = seasonRes.statusCode;
      return { error: seasonRes.error, message: seasonRes.message };
    }
    const result = build(seasonRes.data);
    if (isHandled(result)) return result.body;
    set.headers["etag"] = computeEtag(JSON.stringify(result));
    return result;
  };
  const notFound = (set: FeedSet, message: string) => {
    set.status = 404;
    return { [HANDLED]: true, body: { error: "not_found", message } };
  };

  return new Elysia({ prefix: "/api/feed" })
    .onBeforeHandle(({ set }) => {
      set.headers["cache-control"] = "no-cache";
    })

    .get("/standings", ({ set }) =>
      withSeason(set, ({ state }) => {
        const rawRows = computeDriverStandings(state);
        const driverMap = new Map(state.drivers.map((d) => [d.code, d.name]));
        const rows = rawRows.map((r) => ({
          rank: r.rank,
          driver: r.id,
          id: r.id,
          name: driverMap.get(r.id) ?? r.id,
          points: r.points,
          basePoints: r.basePoints,
          deltaPoints: r.delta,
          baseRank: r.baseRank,
          deltaRank: r.baseRank - r.rank,
        }));
        return { ...feedMeta(state), rows, ...flattenTopN("", rows, 10) };
      }),
    )

    .get("/status", ({ set }) =>
      withSeason(set, ({ state }) => {
        const rawRows = driverStatus(state);
        const driverMap = new Map(state.drivers.map((d) => [d.code, d.name]));
        const best = bestPositions(driverPositionEntries(rawRows));
        const rows = rawRows.map((r, i) => ({
          driver: r.driver,
          name: driverMap.get(r.driver) ?? r.driver,
          status: r.status,
          points: r.points,
          maxPossible: r.maxPossible,
          gapToLeader: r.gapToLeader,
          pointsToClinch: r.pointsToClinch,
          best_position: best.get(r.driver) ?? i + 1,
        }));
        return { ...feedMeta(state), rows, ...flattenTopN("", rows, 10), ...flattenBest(rows, 10) };
      }),
    )

    .get("/path/:driver", ({ params, set }) =>
      withSeason(set, ({ state }) => {
        const code = params.driver.toUpperCase();
        const driverInfo = state.drivers.find((d) => d.code.toUpperCase() === code);
        if (!driverInfo || !driverInfo.active) {
          return notFound(set, `Driver "${params.driver}" not found or not active`);
        }
        return { ...feedMeta(state), ...solveWdc(state, driverInfo.code) };
      }),
    )

    .get("/team-status", ({ set }) =>
      withSeason(set, ({ state }) => {
        const scenario = activeScenario(state);
        const teamNames = new Map(state.teams.map((t) => [t.id, t.name]));
        const statusRows = teamStatus(state, scenario ? { locks: scenario.locks } : undefined);
        const best = bestPositions(teamPositionEntries(statusRows));
        const rows: TeamStatusFeedRow[] = statusRows.map((r, i) => ({
          rank: i + 1,
          team: r.team,
          name: teamNames.get(r.team) ?? r.team,
          points: r.points,
          status: r.status,
          max_possible: r.maxPossible,
          gap_to_leader: r.gapToLeader,
          points_to_clinch: r.pointsToClinch,
          best_position: best.get(r.team) ?? i + 1,
        }));
        return {
          ...feedMeta(state),
          scenario: scenario ? { id: scenario.id, name: scenario.name } : null,
          rows,
          ...flattenTeamStatus(rows, 10),
        };
      }),
    )

    .get("/team-path/:team", ({ params, set }) =>
      withSeason(set, ({ state }) => {
        const id = params.team.toUpperCase();
        const teamInfo = state.teams.find((t) => t.id.toUpperCase() === id);
        if (!teamInfo) {
          return notFound(set, `Team "${params.team}" not found`);
        }
        const scenario = activeScenario(state);
        return {
          ...feedMeta(state),
          scenario: scenario ? { id: scenario.id, name: scenario.name } : null,
          ...solveWcc(state, teamInfo.id, scenario ? { locks: scenario.locks } : undefined),
        };
      }),
    )

    .get("/odds", ({ set }) =>
      withSeason(set, ({ state, etag: seasonEtag }) => {
        // An active scenario that no longer fits the season is ignored, so a live overlay keeps showing base odds.
        const scenario = activeScenario(state);
        const base = oddsCache.getOrCompute(oddsCacheKey(seasonEtag, null, oddsParams), () =>
          computeOdds(state, undefined, oddsParams),
        );
        const projected = scenario
          ? oddsCache.getOrCompute(
              oddsCacheKey(seasonEtag, { id: scenario.id, version: scenario.updatedAt }, oddsParams),
              () => computeOdds(state, { locks: scenario.locks }, oddsParams),
            )
          : null;
        set.headers["x-odds-cache"] = base.hit && (projected?.hit ?? true) ? "hit" : "miss";
        return scenario && projected
          ? buildOddsPayload(state, projected.value, { id: scenario.id, name: scenario.name }, base.value)
          : buildOddsPayload(state, base.value, null, null);
      }),
    )

    .get("/grid", ({ set }) =>
      withSeason(set, ({ state, grid }) =>
        grid.effective !== null && grid.round !== null
          ? buildGridFeedPayload(state, grid.round, grid.effective)
          : unavailableFeed(state),
      ),
    )

    .get("/race-forecast", ({ set }) =>
      withSeason(set, ({ state, grid, etag: seasonEtag }) => {
        if (grid.effective === null || grid.round === null) {
          return unavailableFeed(state);
        }
        const field = activeDrivers(state);
        const gridPlaces = state.upcomingGrid?.grid ?? gridFromOrder(grid.effective.order, grid.effective.pit);
        const cached = forecastCache.getOrCompute(oddsCacheKey(seasonEtag, null, oddsParams), () =>
          forecastRace(state, oddsParams, field, gridPlaces),
        );
        set.headers["x-forecast-cache"] = cached.hit ? "hit" : "miss";
        return buildForecastFeedPayload(state, cached.value, field, gridPlaces, grid.effective.source, grid.round);
      }),
    )

    .get("/active-scenario", ({ set }) =>
      withSeason(set, ({ state }) => {
        const activeId = db.getActiveScenarioId();
        const storedScenario = activeId ? db.getScenarioById(activeId, state) : null;
        const scenarioMeta = storedScenario ? { id: storedScenario.id, name: storedScenario.name } : null;
        const scenarioArg = storedScenario?.locks ? { locks: storedScenario.locks } : undefined;
        const driverMap = new Map(state.drivers.map((d) => [d.code, d.name]));
        const teamMap = new Map(state.teams.map((t) => [t.id, t.name]));

        const wdc = computeDriverStandings(state, scenarioArg).map((r) => ({
          rank: r.rank,
          driver: r.id,
          id: r.id,
          name: driverMap.get(r.id) ?? r.id,
          points: r.points,
          basePoints: r.basePoints,
          deltaPoints: r.delta,
          baseRank: r.baseRank,
          deltaRank: r.baseRank - r.rank,
        }));
        const wcc = computeConstructorStandings(state, scenarioArg).map((r) => ({
          rank: r.rank,
          team: r.id,
          id: r.id,
          name: teamMap.get(r.id) ?? r.id,
          points: r.points,
          basePoints: r.basePoints,
          deltaPoints: r.delta,
          baseRank: r.baseRank,
          deltaRank: r.baseRank - r.rank,
        }));
        return {
          ...feedMeta(state),
          scenario: scenarioMeta,
          wdc,
          wcc,
          ...flattenTopN("", wdc, 10),
          ...flattenTopN("wdc_", wdc, 10),
          ...flattenTopN("wcc_", wcc, 10),
        };
      }),
    );
}