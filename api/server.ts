/**
 * To the Flag API server.
 * Elysia backend serving season data, health status, scenarios, and overlay feeds.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Elysia } from "elysia";
import { staticPlugin } from "@elysiajs/static";
import { config } from "../config";
import { SeasonLoader } from "./seasonLoader";

import { ScenarioDatabase } from "./db";
import { createScenarioRoutes } from "./routes/scenarios";
import { createGridRoutes } from "./routes/grid";
import { createFeedRoutes } from "./routes/feed";
import { createLiveRoutes } from "./routes/live";
import { createWeekendRoutes } from "./routes/weekend";
import { WeekendLoader } from "./weekendLoader";
import { checkStartup, decideWrite } from "./access";
import { buildStartupBanner } from "./banner";
import { extractToken, resolveClientIp } from "./guard";
import type { OddsParams } from "../engine/simulate";

/** Output of `bun run build`. Resolved from this file so the server works from any working directory. */
const DIST_DIR = join(import.meta.dir, "..", "dist");

export interface ServerOptions {
  dbPath?: string;
  sessionsDbPath?: string;
  ttfDbPath?: string;
  loader?: SeasonLoader;
  weekendLoader?: WeekendLoader;
  scenarioDb?: ScenarioDatabase;
  /** Model parameters for GET /api/feed/odds; the defaults of `defaultOddsParams` otherwise. */
  oddsParams?: Partial<OddsParams>;
  /** Secret write token (TTF_WRITE_TOKEN); empty/undefined means local-only writing. */
  token?: string | null;
  /** Injectable client IP resolver for tests; defaults to reading server.requestIP(request). */
  clientIp?: (request: Request) => string | null;
  /** Extra host names allowed to send writes (TTF_ALLOWED_HOSTS); defaults to the config. */
  allowedHosts?: readonly string[];
}

/**
 * Validates whether the server can safely start with the given host and token.
 * Returns null on success or an error message if startup checks fail.
 */
export function validateServerStartup(options: {
  host: string;
  token?: string | null;
  allowedHosts?: readonly string[];
}): string | null {
  return checkStartup(options);
}

export function createApp(options?: ServerOptions) {
  const dbPath = options?.dbPath ?? config.f1gstatsDb;
  const sessionsDbPath = options?.sessionsDbPath ?? config.f1gstatsSessionsDb;
  const ttfDbPath = options?.ttfDbPath ?? config.ttfDb;
  const loader = options?.loader ?? new SeasonLoader(dbPath);
  const weekendLoader = options?.weekendLoader ?? new WeekendLoader(sessionsDbPath);
  const scenarioDb = options?.scenarioDb ?? new ScenarioDatabase(ttfDbPath);
  // The season the app serves includes the manual starting grid of the next race, so the loader reads it from here.
  loader.setGridOverrides(scenarioDb);
  const token = options?.token !== undefined ? options.token : config.writeToken;
  const clientIp = options?.clientIp;
  const allowedHosts = options?.allowedHosts ?? config.allowedHosts;

  const app = new Elysia();

  if (existsSync(DIST_DIR)) {
    // etag: false keeps the plugin from caching responses in memory, so a rebuilt UI is served at once.
    app.use(staticPlugin({ assets: DIST_DIR, prefix: "", etag: false, headers: { "Cache-Control": "no-cache" } }));
  }

  app.get("/api/health", ({ set }) => {
    const result = loader.getSeason();
    if (!result.ok) {
      set.status = result.statusCode;
      return { error: result.error, message: result.message };
    }
    const { state, schemaVersion } = result.data;
    return {
      ok: true,
      season: state.season,
      asOfRound: state.asOfRound,
      dataStatus: state.health.status,
      checkedAt: state.health.checkedAt,
      schemaVersion,
    };
  });

  app.get("/api/access", ({ request, server }) => {
    const ip = resolveClientIp(request, server, clientIp);
    const presented = extractToken(request);
    const writeRequiresToken = Boolean(token && token.length > 0);
    const decision = decideWrite({ token, clientIp: ip, presented });
    return {
      writeRequiresToken,
      canWrite: decision === "allow",
    };
  });

  app.get("/api/season", ({ request, set }) => {
    const result = loader.getSeason();
    if (!result.ok) {
      set.status = result.statusCode;
      return { error: result.error, message: result.message };
    }
    const { state, etag } = result.data;

    const ifNoneMatch = request.headers.get("if-none-match");
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
      set.status = 304;
      set.headers["etag"] = etag;
      return;
    }

    set.headers["etag"] = etag;
    return state;
  });

  app.use(createScenarioRoutes(loader, scenarioDb, { token, clientIp, allowedHosts }));
  app.use(createGridRoutes(loader, scenarioDb, { token, clientIp, allowedHosts }));
  app.use(createFeedRoutes(loader, scenarioDb, options?.oddsParams));
  app.use(createLiveRoutes(loader, { token, clientIp, allowedHosts }));
  app.use(createWeekendRoutes(weekendLoader));

  return app;
}

export const app = createApp();

if (import.meta.main) {
  const startupError = checkStartup({ host: config.host, token: config.writeToken, allowedHosts: config.allowedHosts });
  if (startupError) {
    console.error(`Startup error: ${startupError}`);
    process.exit(1);
  }

  app.listen({ port: config.port, hostname: config.host }, () => {
    const banner = buildStartupBanner({
      host: config.host,
      port: config.port,
      token: config.writeToken,
    });
    console.log(banner);
  });
}
