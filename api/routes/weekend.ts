/**
 * Weekend analysis API routes (read-only, memoized per session/round + fetched_at + file stamp).
 */
import { statSync } from "node:fs";
import { Elysia } from "elysia";
import {
  findReferenceRaceSession,
  findRoundQualifyingSession,
  hasSessionsDb,
  loadRoundPracticeBundles,
  loadSeasonOverviewData,
  loadSessionBundle,
  loadSessionMeta,
  loadSessionsIndex,
} from "../../data/loadSessions";
import { analyzeDegradation } from "../../engine/degradation";
import { cleanSessionLaps } from "../../engine/laps";
import { analyzeLongRuns } from "../../engine/longRun";
import { estimateCircuitPitLoss } from "../../engine/pitLoss";
import { analyzeQualifyingSession } from "../../engine/qualifying";
import { analyzeRaceSession, type RaceGridSource } from "../../engine/raceAnalysis";
import { buildSeasonH2hCatalog } from "../../engine/seasonH2h";
import { computeStandingsTrend } from "../../engine/standingsTrend";
import { estimatePreRaceStrategy, type CompoundModelInput } from "../../engine/strategy";
import { summarizeSessionWeather } from "../../engine/weather";
import type { DryCompound, SessionBundle, SessionGridRow, SessionMeta } from "../../engine/weekendTypes";

const COMPETITIVE_TYPES = new Set(["Qualifying", "Sprint Qualifying", "Race", "Sprint"]);

function parsePositiveInt(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function createMemo(dbPath: string) {
  const memo = new Map<string, unknown>();
  const fileStamp = () => {
    try {
      const st = statSync(dbPath);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return "missing";
    }
  };
  return <T>(key: string, compute: () => T): T => {
    const fullKey = `${fileStamp()}::${key}`;
    if (memo.has(fullKey)) return memo.get(fullKey) as T;
    const value = compute();
    memo.set(fullKey, value);
    return value;
  };
}

function sessionWeather(bundle: SessionBundle) {
  return summarizeSessionWeather(bundle.weather, {
    sessionDateStart: bundle.session.dateStart,
    sessionDateEnd: bundle.session.dateEnd,
  });
}

function maxBundleLaps(bundle: SessionBundle): number {
  return Math.max(
    bundle.laps.reduce((m, l) => (l.lapNumber > m ? l.lapNumber : m), 0),
    bundle.results.reduce((m, r) => ((r.numberOfLaps ?? 0) > m ? (r.numberOfLaps ?? 0) : m), 0),
  );
}

type StatusSet = { status?: number | string };

export function createWeekendRoutes(dbPath: string) {
  const getOrCompute = createMemo(dbPath);

  const requireAvailable = (set: StatusSet) => {
    if (hasSessionsDb(dbPath)) return null;
    set.status = 503;
    return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
  };

  const resolveSession = (
    rawKey: string | undefined,
    set: StatusSet,
  ): { ok: true; sessionKey: number; meta: SessionMeta } | { ok: false; body: unknown } => {
    const unavail = requireAvailable(set);
    if (unavail) return { ok: false, body: unavail };
    const sessionKey = parsePositiveInt(rawKey);
    if (sessionKey === null) {
      set.status = 400;
      return { ok: false, body: { error: "INVALID_SESSION_KEY", message: "sessionKey must be a positive integer." } };
    }
    const meta = loadSessionMeta(dbPath, sessionKey);
    if (!meta) {
      set.status = 404;
      return { ok: false, body: { error: "SESSION_NOT_FOUND", message: `Session ${sessionKey} not found.` } };
    }
    return { ok: true, sessionKey, meta };
  };

  const resolveSeasonStamp = (
    rawSeason: string | undefined,
    set: StatusSet,
  ): { ok: true; season: number; stamp: string } | { ok: false; body: unknown } => {
    const unavail = requireAvailable(set);
    if (unavail) return { ok: false, body: unavail };
    const season = parsePositiveInt(rawSeason);
    if (season === null) {
      set.status = 400;
      return { ok: false, body: { error: "INVALID_SEASON", message: "season must be a positive integer." } };
    }
    const comp = loadSessionsIndex(dbPath, season).sessions.filter((s) => COMPETITIVE_TYPES.has(s.sessionType));
    if (comp.length === 0) {
      set.status = 404;
      return { ok: false, body: { error: "SEASON_NOT_FOUND", message: `No competitive sessions found for season ${season}.` } };
    }
    return { ok: true, season, stamp: comp.map((s) => `${s.sessionKey}@${s.fetchedAt}`).join(",") };
  };

  return new Elysia({ prefix: "/api/weekend" })
    .get("/", ({ query, set }) => {
      if (!hasSessionsDb(dbPath)) {
        return {
          available: false,
          message: "Sessions database not found. Run `bun run refresh` (or fetch_sessions.py) to fetch OpenF1 session data.",
          seasons: [] as number[],
          selectedSeason: null,
          lastFetchedAt: null,
          rounds: [],
        };
      }
      const seasonParam = parsePositiveInt(typeof query.season === "string" ? query.season : undefined);
      try {
        const index = loadSessionsIndex(dbPath, seasonParam ?? undefined);
        const selectedSeason = seasonParam ?? index.seasons[0] ?? null;
        const sessions =
          selectedSeason !== null ? index.sessions.filter((s) => s.season === selectedSeason) : index.sessions;

        const roundMap = new Map<
          number,
          {
            season: number;
            round: number;
            raceName: string;
            circuitId: string | null;
            circuitName: string | null;
            location: string | null;
            countryName: string | null;
            sessions: typeof sessions;
          }
        >();
        for (const s of sessions) {
          let entry = roundMap.get(s.round);
          if (!entry) {
            entry = {
              season: s.season,
              round: s.round,
              raceName: s.raceName,
              circuitId: s.circuitId,
              circuitName: s.circuitName,
              location: s.location,
              countryName: s.countryName,
              sessions: [],
            };
            roundMap.set(s.round, entry);
          }
          entry.sessions.push(s);
        }

        return {
          available: true,
          schemaVersion: index.schemaVersion,
          seasons: index.seasons,
          selectedSeason,
          lastFetchedAt: index.lastFetchedAt,
          rounds: [...roundMap.values()].sort((a, b) => a.round - b.round),
        };
      } catch (err) {
        set.status = 500;
        return {
          available: false,
          error: "SESSIONS_LOAD_ERROR",
          message: err instanceof Error ? err.message : String(err),
        };
      }
    })
    .get("/:sessionKey/practice", ({ params, set }) => {
      const resolved = resolveSession(params.sessionKey, set);
      if (!resolved.ok) return resolved.body;
      const { sessionKey, meta } = resolved;

      return getOrCompute(`practice:${sessionKey}:${meta.fetchedAt}`, () => {
        const bundle = loadSessionBundle(dbPath, sessionKey)!;
        const cleaned = cleanSessionLaps(bundle);
        const ref = findReferenceRaceSession(dbPath, meta.circuitId, meta.season);
        const refBundle = ref ? loadSessionBundle(dbPath, ref.session.sessionKey) : null;
        const raceLaps = refBundle ? maxBundleLaps(refBundle) : 57;
        const fuel = { raceLaps: raceLaps > 0 ? raceLaps : 57 };
        return {
          session: bundle.session,
          cleanSummary: {
            totalLaps: bundle.laps.length,
            cleanLapCount: cleaned.laps.length,
            dropped: cleaned.dropped,
          },
          longRuns: analyzeLongRuns(bundle, { fuel }),
          degradation: analyzeDegradation([bundle], { fuel }),
          weather: sessionWeather(bundle),
        };
      });
    })
    .get("/:sessionKey/qualifying", ({ params, set }) => {
      const resolved = resolveSession(params.sessionKey, set);
      if (!resolved.ok) return resolved.body;
      const { sessionKey, meta } = resolved;

      return getOrCompute(`qualifying:${sessionKey}:${meta.fetchedAt}`, () => {
        const bundle = loadSessionBundle(dbPath, sessionKey)!;
        return { ...analyzeQualifyingSession(bundle), weather: sessionWeather(bundle) };
      });
    })
    .get("/:sessionKey/race", ({ params, set }) => {
      const resolved = resolveSession(params.sessionKey, set);
      if (!resolved.ok) return resolved.body;
      const { sessionKey, meta } = resolved;

      const qualiMeta = findRoundQualifyingSession(dbPath, meta.season, meta.round, meta.sessionType);
      const gridStamp = qualiMeta ? `${qualiMeta.sessionKey}@${qualiMeta.fetchedAt}` : "none";

      let gpRefMeta: SessionMeta | null = null;
      let gpRefStamp = "self";
      if (meta.sessionType === "Sprint") {
        const seasonIndex = loadSessionsIndex(dbPath, meta.season);
        gpRefMeta =
          seasonIndex.sessions.find((s) => s.round === meta.round && s.sessionType === "Race") ??
          findReferenceRaceSession(dbPath, meta.circuitId, meta.season)?.session ??
          null;
        gpRefStamp = gpRefMeta ? `${gpRefMeta.sessionKey}@${gpRefMeta.fetchedAt}` : "none";
      }

      return getOrCompute(`race:${sessionKey}:${meta.fetchedAt}:grid:${gridStamp}:gp:${gpRefStamp}`, () => {
        const bundle = loadSessionBundle(dbPath, sessionKey)!;
        let startingGrid: SessionGridRow[] = [];
        let gridSource: RaceGridSource = "none";

        if (qualiMeta) {
          const qualiBundle = loadSessionBundle(dbPath, qualiMeta.sessionKey);
          if (qualiBundle && qualiBundle.startingGrid.length > 0) {
            startingGrid = qualiBundle.startingGrid;
            gridSource = "starting_grid";
          } else if (qualiBundle && qualiBundle.results.some((r) => r.position !== null)) {
            startingGrid = qualiBundle.results
              .filter((r) => r.position !== null && r.position > 0)
              .sort((a, b) => a.position! - b.position!)
              .map((r) => ({
                driverNumber: r.driverNumber,
                position: r.position!,
                lapDuration: null,
              }));
            gridSource = "qualifying_order";
          }
        }

        if (startingGrid.length === 0 && bundle.startingGrid.length > 0) {
          startingGrid = bundle.startingGrid;
          gridSource = "starting_grid";
        }

        let gpRaceLaps: number | null = null;
        if (gpRefMeta) {
          const gpBundle = loadSessionBundle(dbPath, gpRefMeta.sessionKey);
          if (gpBundle) {
            const maxLaps = maxBundleLaps(gpBundle);
            if (maxLaps > 0) gpRaceLaps = maxLaps;
          }
        }

        return {
          ...analyzeRaceSession(bundle, { startingGrid, gridSource, gpRaceLaps }),
          weather: sessionWeather(bundle),
        };
      });
    })
    .get("/round/:round/strategy", ({ params, query, set }) => {
      const unavail = requireAvailable(set);
      if (unavail) return unavail;
      const round = parsePositiveInt(params.round);
      if (round === null) {
        set.status = 400;
        return { error: "INVALID_ROUND", message: "round must be a positive integer." };
      }
      const index = loadSessionsIndex(dbPath);
      const seasonParam = parsePositiveInt(typeof query.season === "string" ? query.season : undefined);
      const season = seasonParam ?? index.seasons[0];
      if (!season) {
        set.status = 404;
        return { error: "NO_SEASONS", message: "No seasons present in sessions database." };
      }

      const roundSessions = index.sessions.filter((s) => s.season === season && s.round === round);
      if (roundSessions.length === 0) {
        set.status = 404;
        return { error: "ROUND_NOT_FOUND", message: `Round ${round} for season ${season} not found.` };
      }

      const first = roundSessions[0]!;
      const ref = findReferenceRaceSession(dbPath, first.circuitId, season);
      const stamp = [
        ...roundSessions.map((s) => `${s.sessionKey}@${s.fetchedAt}`),
        ref ? `ref:${ref.session.sessionKey}@${ref.session.fetchedAt}` : "ref:none",
      ].join(",");

      return getOrCompute(`strategy:${season}:${round}:${stamp}`, () => {
        const practiceBundles = loadRoundPracticeBundles(dbPath, season, round);
        const refBundle = ref ? loadSessionBundle(dbPath, ref.session.sessionKey) : null;
        const pitLoss = refBundle
          ? estimateCircuitPitLoss(refBundle, { isSameSeasonFallback: ref!.isSameSeasonFallback })
          : null;
        const raceLaps = pitLoss && pitLoss.raceLaps > 0 ? pitLoss.raceLaps : 57;
        const fuel = { raceLaps };

        const degradation = analyzeDegradation(practiceBundles, { fuel });
        const longRuns =
          practiceBundles.length > 0
            ? analyzeLongRuns(practiceBundles[practiceBundles.length - 1]!, { fuel })
            : null;

        const compounds: Partial<Record<DryCompound, CompoundModelInput>> = {};
        for (const row of degradation.byCompound) {
          compounds[row.compound] = {
            basePaceSec: row.basePaceSec,
            degSecPerLap: row.correctedSlopeSecPerLap,
            stintCount: row.stintCount,
          };
        }

        const strategy = estimatePreRaceStrategy({
          raceLaps,
          pitLossSec: pitLoss?.estimatedPitLossSec ?? 0,
          compounds,
        });

        return {
          season,
          round,
          raceName: first.raceName,
          circuitId: first.circuitId,
          circuitName: first.circuitName,
          practiceSessionsUsed: practiceBundles.map((b) => ({
            sessionKey: b.session.sessionKey,
            sessionType: b.session.sessionType,
          })),
          pitLoss,
          longRuns,
          degradation,
          strategy,
        };
      });
    })
    .get("/season/:season/h2h", ({ params, set }) => {
      const resolved = resolveSeasonStamp(params.season, set);
      if (!resolved.ok) return resolved.body;
      const { season, stamp } = resolved;

      return getOrCompute(`h2h:${season}:${stamp}`, () => {
        const dataset = loadSeasonOverviewData(dbPath, season)!;
        return { ...buildSeasonH2hCatalog(dataset), dataset };
      });
    })
    .get("/season/:season/standings", ({ params, set }) => {
      const resolved = resolveSeasonStamp(params.season, set);
      if (!resolved.ok) return resolved.body;
      const { season, stamp } = resolved;

      return getOrCompute(`standings:${season}:${stamp}`, () => {
        const dataset = loadSeasonOverviewData(dbPath, season)!;
        return computeStandingsTrend(dataset);
      });
    });
}
