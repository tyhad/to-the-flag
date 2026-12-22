/**
 * Weekend analysis API routes (read-only, memoized per session/round + fetched_at).
 */
import { Elysia } from "elysia";
import { analyzeDegradation } from "../../engine/degradation";
import { cleanSessionLaps } from "../../engine/laps";
import { analyzeLongRuns } from "../../engine/longRun";
import { estimateCircuitPitLoss } from "../../engine/pitLoss";
import { analyzeQualifyingSession } from "../../engine/qualifying";
import { analyzeRaceSession, type RaceGridSource } from "../../engine/raceAnalysis";
import { buildSeasonH2hCatalog, computeDriverH2h } from "../../engine/seasonH2h";
import { computeStandingsTrend } from "../../engine/standingsTrend";
import { estimatePreRaceStrategy, type CompoundModelInput } from "../../engine/strategy";
import { summarizeSessionWeather } from "../../engine/weather";
import type { DryCompound, SessionGridRow } from "../../engine/weekendTypes";
import type { WeekendLoader } from "../weekendLoader";

function parsePositiveInt(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const COMPETITIVE_TYPES = new Set(["Qualifying", "Sprint Qualifying", "Race", "Sprint"]);

function competitiveSeasonStamp(loader: WeekendLoader, season: number): string | null {
  const index = loader.getIndex(season);
  const comp = index.sessions.filter((s) => COMPETITIVE_TYPES.has(s.sessionType));
  if (comp.length === 0) return null;
  return comp.map((s) => `${s.sessionKey}@${s.fetchedAt}`).join(",");
}

export function createWeekendRoutes(loader: WeekendLoader) {
  return new Elysia({ prefix: "/api/weekend" })
    .get("/", ({ query, set }) => {
      if (!loader.isAvailable()) {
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
        const index = loader.getIndex(seasonParam ?? undefined);
        const selectedSeason = seasonParam ?? index.seasons[0] ?? null;
        const sessions =
          selectedSeason !== null
            ? index.sessions.filter((s) => s.season === selectedSeason)
            : index.sessions;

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
      if (!loader.isAvailable()) {
        set.status = 503;
        return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
      }
      const sessionKey = parsePositiveInt(params.sessionKey);
      if (sessionKey === null) {
        set.status = 400;
        return { error: "INVALID_SESSION_KEY", message: "sessionKey must be a positive integer." };
      }
      const meta = loader.getSessionMeta(sessionKey);
      if (!meta) {
        set.status = 404;
        return { error: "SESSION_NOT_FOUND", message: `Session ${sessionKey} not found.` };
      }

      return loader.getOrCompute(`practice:${sessionKey}:${meta.fetchedAt}`, () => {
        const bundle = loader.getSessionBundle(sessionKey)!;
        const cleaned = cleanSessionLaps(bundle);
        const ref = loader.findReferenceRace(meta.circuitId, meta.season);
        const refBundle = ref ? loader.getSessionBundle(ref.session.sessionKey) : null;
        const raceLaps = refBundle
          ? Math.max(
              refBundle.laps.reduce((m, l) => (l.lapNumber > m ? l.lapNumber : m), 0),
              refBundle.results.reduce((m, r) => ((r.numberOfLaps ?? 0) > m ? (r.numberOfLaps ?? 0) : m), 0),
            )
          : 57;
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
          weather: summarizeSessionWeather(bundle.weather, {
            sessionDateStart: bundle.session.dateStart,
            sessionDateEnd: bundle.session.dateEnd,
          }),
        };
      });
    })
    .get("/:sessionKey/qualifying", ({ params, set }) => {
      if (!loader.isAvailable()) {
        set.status = 503;
        return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
      }
      const sessionKey = parsePositiveInt(params.sessionKey);
      if (sessionKey === null) {
        set.status = 400;
        return { error: "INVALID_SESSION_KEY", message: "sessionKey must be a positive integer." };
      }
      const meta = loader.getSessionMeta(sessionKey);
      if (!meta) {
        set.status = 404;
        return { error: "SESSION_NOT_FOUND", message: `Session ${sessionKey} not found.` };
      }

      return loader.getOrCompute(`qualifying:${sessionKey}:${meta.fetchedAt}`, () => {
        const bundle = loader.getSessionBundle(sessionKey)!;
        return {
          ...analyzeQualifyingSession(bundle),
          weather: summarizeSessionWeather(bundle.weather, {
            sessionDateStart: bundle.session.dateStart,
            sessionDateEnd: bundle.session.dateEnd,
          }),
        };
      });
    })
    .get("/:sessionKey/race", ({ params, set }) => {
      if (!loader.isAvailable()) {
        set.status = 503;
        return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
      }
      const sessionKey = parsePositiveInt(params.sessionKey);
      if (sessionKey === null) {
        set.status = 400;
        return { error: "INVALID_SESSION_KEY", message: "sessionKey must be a positive integer." };
      }
      const meta = loader.getSessionMeta(sessionKey);
      if (!meta) {
        set.status = 404;
        return { error: "SESSION_NOT_FOUND", message: `Session ${sessionKey} not found.` };
      }

      const qualiMeta = loader.findRoundQualifying(meta.season, meta.round, meta.sessionType);
      const gridStamp = qualiMeta ? `${qualiMeta.sessionKey}@${qualiMeta.fetchedAt}` : "none";

      let gpRefMeta = null;
      let gpRefStamp = "self";
      if (meta.sessionType === "Sprint") {
        const seasonIndex = loader.getIndex(meta.season);
        gpRefMeta =
          seasonIndex.sessions.find((s) => s.round === meta.round && s.sessionType === "Race") ??
          loader.findReferenceRace(meta.circuitId, meta.season)?.session ??
          null;
        gpRefStamp = gpRefMeta ? `${gpRefMeta.sessionKey}@${gpRefMeta.fetchedAt}` : "none";
      }

      return loader.getOrCompute(`race:${sessionKey}:${meta.fetchedAt}:grid:${gridStamp}:gp:${gpRefStamp}`, () => {
        const bundle = loader.getSessionBundle(sessionKey)!;
        let startingGrid: SessionGridRow[] = [];
        let gridSource: RaceGridSource = "none";

        if (qualiMeta) {
          const qualiBundle = loader.getSessionBundle(qualiMeta.sessionKey);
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
          const gpBundle = loader.getSessionBundle(gpRefMeta.sessionKey);
          if (gpBundle) {
            const maxLaps = Math.max(
              gpBundle.laps.reduce((m, l) => (l.lapNumber > m ? l.lapNumber : m), 0),
              gpBundle.results.reduce((m, r) => ((r.numberOfLaps ?? 0) > m ? (r.numberOfLaps ?? 0) : m), 0),
            );
            if (maxLaps > 0) gpRaceLaps = maxLaps;
          }
        }

        return {
          ...analyzeRaceSession(bundle, { startingGrid, gridSource, gpRaceLaps }),
          weather: summarizeSessionWeather(bundle.weather, {
            sessionDateStart: bundle.session.dateStart,
            sessionDateEnd: bundle.session.dateEnd,
          }),
        };
      });
    })
    .get("/round/:round/strategy", ({ params, query, set }) => {
      if (!loader.isAvailable()) {
        set.status = 503;
        return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
      }
      const round = parsePositiveInt(params.round);
      if (round === null) {
        set.status = 400;
        return { error: "INVALID_ROUND", message: "round must be a positive integer." };
      }
      const index = loader.getIndex();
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
      const ref = loader.findReferenceRace(first.circuitId, season);
      const stamp = [
        ...roundSessions.map((s) => `${s.sessionKey}@${s.fetchedAt}`),
        ref ? `ref:${ref.session.sessionKey}@${ref.session.fetchedAt}` : "ref:none",
      ].join(",");

      return loader.getOrCompute(`strategy:${season}:${round}:${stamp}`, () => {
        const practiceBundles = loader.getRoundPracticeBundles(season, round);
        const refBundle = ref ? loader.getSessionBundle(ref.session.sessionKey) : null;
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
    .get("/season/:season/h2h", ({ params, query, set }) => {
      if (!loader.isAvailable()) {
        set.status = 503;
        return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
      }
      const season = parsePositiveInt(params.season);
      if (season === null) {
        set.status = 400;
        return { error: "INVALID_SEASON", message: "season must be a positive integer." };
      }
      const stamp = competitiveSeasonStamp(loader, season);
      if (stamp === null) {
        set.status = 404;
        return { error: "SEASON_NOT_FOUND", message: `No competitive sessions found for season ${season}.` };
      }

      const cached = loader.getOrCompute(`h2h:${season}:${stamp}`, () => {
        const dataset = loader.getSeasonOverview(season)!;
        return {
          dataset,
          catalog: buildSeasonH2hCatalog(dataset),
        };
      });

      const driverA = typeof query.driverA === "string" ? query.driverA.trim() : "";
      const driverB = typeof query.driverB === "string" ? query.driverB.trim() : "";
      const selectedComparison =
        driverA && driverB ? computeDriverH2h(cached.dataset, driverA, driverB) : undefined;

      return {
        ...cached.catalog,
        dataset: cached.dataset,
        ...(selectedComparison !== undefined ? { selectedComparison } : {}),
      };
    })
    .get("/season/:season/standings", ({ params, set }) => {
      if (!loader.isAvailable()) {
        set.status = 503;
        return { error: "SESSIONS_UNAVAILABLE", message: "Sessions database not found." };
      }
      const season = parsePositiveInt(params.season);
      if (season === null) {
        set.status = 400;
        return { error: "INVALID_SEASON", message: "season must be a positive integer." };
      }
      const stamp = competitiveSeasonStamp(loader, season);
      if (stamp === null) {
        set.status = 404;
        return { error: "SEASON_NOT_FOUND", message: `No competitive sessions found for season ${season}.` };
      }

      return loader.getOrCompute(`standings:${season}:${stamp}`, () => {
        const dataset = loader.getSeasonOverview(season)!;
        return computeStandingsTrend(dataset);
      });
    });
}
