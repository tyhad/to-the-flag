import { describe, expect, test } from "bun:test";
import { createApp } from "../api/server";
import { buildFixtureDb, buildSessionsDb } from "./dbHelpers";

function makeTestSessionsDb() {
  const fpLaps = Array.from({ length: 7 }, (_, i) => ({
    sessionKey: 201,
    season: 2026,
    driverNumber: 1,
    lapNumber: i + 1,
    dateStart: `2026-11-20T04:0${i}:00Z`,
    lapDuration: 92.0 + 0.04 * i,
    s1: 28.0,
    s2: 32.0,
    s3: 32.0 + 0.04 * i,
    isPitOutLap: i === 0,
  }));
  const raceLaps = Array.from({ length: 12 }, (_, i) => ({
    sessionKey: 203,
    season: 2026,
    driverNumber: 1,
    lapNumber: i + 1,
    lapDuration: i === 5 ? 102 : i === 6 ? 100 : 90,
    isPitOutLap: i === 6,
  }));
  return buildSessionsDb({
    sessions: [
      { sessionKey: 201, season: 2026, round: 21, raceName: "Las Vegas Grand Prix", circuitId: "vegas", sessionType: "FP2", dateStart: "2026-11-20T04:00:00Z" },
      { sessionKey: 202, season: 2026, round: 21, raceName: "Las Vegas Grand Prix", circuitId: "vegas", sessionType: "Qualifying", dateStart: "2026-11-21T04:00:00Z" },
      { sessionKey: 203, season: 2026, round: 21, raceName: "Las Vegas Grand Prix", circuitId: "vegas", sessionType: "Race", dateStart: "2026-11-22T04:00:00Z" },
    ],
    drivers: [
      { sessionKey: 201, season: 2026, driverNumber: 1, driverAbbr: "VER", teamName: "Red Bull" },
      { sessionKey: 202, season: 2026, driverNumber: 1, driverAbbr: "VER", teamName: "Red Bull" },
      { sessionKey: 202, season: 2026, driverNumber: 12, driverAbbr: "ANT", teamName: "Mercedes" },
      { sessionKey: 203, season: 2026, driverNumber: 1, driverAbbr: "VER", teamName: "Red Bull" },
    ],
    stints: [
      { sessionKey: 201, season: 2026, driverNumber: 1, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 7 },
    ],
    laps: [
      ...fpLaps,
      { sessionKey: 202, season: 2026, driverNumber: 12, lapNumber: 1, lapDuration: 89.0, s1: 27.0, s2: 31.0, s3: 31.0 },
      { sessionKey: 202, season: 2026, driverNumber: 1, lapNumber: 1, lapDuration: 89.2, s1: 27.1, s2: 31.1, s3: 31.0 },
      ...raceLaps,
    ],
    pits: [
      { sessionKey: 203, season: 2026, driverNumber: 1, lapNumber: 5, laneDuration: 21.5, stopDuration: 2.4 },
      { sessionKey: 203, season: 2026, driverNumber: 1, lapNumber: 8, laneDuration: 21.8, stopDuration: 2.5 },
      { sessionKey: 203, season: 2026, driverNumber: 1, lapNumber: 10, laneDuration: 21.6, stopDuration: 2.3 },
    ],
    results: [
      { sessionKey: 202, season: 2026, driverNumber: 12, position: 1, q1Sec: 90.0, q2Sec: 89.5, q3Sec: 89.0 },
      { sessionKey: 202, season: 2026, driverNumber: 1, position: 2, q1Sec: 90.1, q2Sec: 89.7, q3Sec: 89.2 },
      { sessionKey: 203, season: 2026, driverNumber: 1, position: 1, numberOfLaps: 50 },
    ],
    startingGrid: [
      { sessionKey: 202, season: 2026, driverNumber: 1, position: 1 },
      { sessionKey: 202, season: 2026, driverNumber: 12, position: 6 },
    ],
  });
}

describe("/api/weekend", () => {
  test("returns available: false gracefully when sessions DB is missing", async () => {
    const dbPath = buildFixtureDb();
    const ttfDbPath = `${dbPath}.ttf`;
    const app = createApp({ dbPath, sessionsDbPath: `${dbPath}.missing.sqlite`, ttfDbPath });
    const res = await app.handle(new Request("http://test/api/weekend"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { available: boolean; rounds: unknown[] };
    expect(body.available).toBe(false);
    expect(body.rounds).toEqual([]);
  });

  test("serves index, practice, qualifying, and strategy endpoints", async () => {
    const dbPath = buildFixtureDb();
    const ttfDbPath = `${dbPath}.ttf`;
    const sessions = makeTestSessionsDb();
    try {
      const app = createApp({ dbPath, sessionsDbPath: sessions.dbPath, ttfDbPath });

      const idxRes = await app.handle(new Request("http://test/api/weekend?season=2026"));
      expect(idxRes.status).toBe(200);
      const idx = (await idxRes.json()) as { available: boolean; rounds: { round: number; sessions: unknown[] }[] };
      expect(idx.available).toBe(true);
      expect(idx.rounds.length).toBe(1);
      expect(idx.rounds[0]!.sessions.length).toBe(3);

      const fpRes = await app.handle(new Request("http://test/api/weekend/201/practice"));
      expect(fpRes.status).toBe(200);
      const fp = (await fpRes.json()) as { longRuns: { stints: unknown[] }; degradation: { byCompound: unknown[] } };
      expect(fp.longRuns.stints.length).toBe(1);
      expect(fp.degradation.byCompound.length).toBe(1);

      const qRes = await app.handle(new Request("http://test/api/weekend/202/qualifying"));
      expect(qRes.status).toBe(200);
      const q = (await qRes.json()) as { poleSec: number; hasOfficialGrid: boolean; drivers: { driverAbbr: string; gridDelta: number }[] };
      expect(q.poleSec).toBe(89.0);
      expect(q.hasOfficialGrid).toBe(true);
      expect(q.drivers[0]!.gridDelta).toBe(-5);

      const sRes = await app.handle(new Request("http://test/api/weekend/round/21/strategy?season=2026"));
      expect(sRes.status).toBe(200);
      const s = (await sRes.json()) as { pitLoss: { label: string; estimatedPitLossSec: number }; strategy: { available: boolean; bestOverall: unknown } };
      expect(s.pitLoss.label).toBe("2026 race (same-season test)");
      expect(s.pitLoss.estimatedPitLossSec).toBeGreaterThan(20);
      expect(s.strategy.available).toBe(true);
      expect(s.strategy.bestOverall).not.toBeNull();

      const missingRes = await app.handle(new Request("http://test/api/weekend/99999/practice"));
      expect(missingRes.status).toBe(404);
    } finally {
      sessions.cleanup();
    }
  });

  test("serves /api/weekend/:sessionKey/race with qualifying grid lookup, sprint fallback, memoization, and errors", async () => {
    const dbPath = buildFixtureDb();
    const ttfDbPath = `${dbPath}.ttf`;
    const sessions = buildSessionsDb({
      sessions: [
        { sessionKey: 301, season: 2026, round: 21, raceName: "Las Vegas GP", circuitId: "vegas", sessionType: "Qualifying", dateStart: "2026-11-21T04:00:00Z" },
        { sessionKey: 302, season: 2026, round: 21, raceName: "Las Vegas GP", circuitId: "vegas", sessionType: "Race", dateStart: "2026-11-22T04:00:00Z" },
        { sessionKey: 303, season: 2026, round: 21, raceName: "Las Vegas GP", circuitId: "vegas", sessionType: "Sprint Qualifying", dateStart: "2026-11-20T04:00:00Z" },
        { sessionKey: 304, season: 2026, round: 21, raceName: "Las Vegas GP", circuitId: "vegas", sessionType: "Sprint", dateStart: "2026-11-20T20:00:00Z" },
      ],
      drivers: [
        { sessionKey: 302, season: 2026, driverNumber: 1, driverAbbr: "VER", teamName: "Red Bull Racing" },
        { sessionKey: 302, season: 2026, driverNumber: 12, driverAbbr: "ANT", teamName: "Mercedes" },
        { sessionKey: 304, season: 2026, driverNumber: 1, driverAbbr: "VER", teamName: "Red Bull Racing" },
        { sessionKey: 304, season: 2026, driverNumber: 12, driverAbbr: "ANT", teamName: "Mercedes" },
      ],
      stints: [
        { sessionKey: 302, season: 2026, driverNumber: 1, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 4 },
        { sessionKey: 302, season: 2026, driverNumber: 12, stintNumber: 1, compound: "SOFT", lapStart: 1, lapEnd: 4 },
      ],
      laps: [
        { sessionKey: 302, season: 2026, driverNumber: 1, lapNumber: 1, dateStart: "2026-11-22T04:00:00Z", lapDuration: 92 },
        { sessionKey: 302, season: 2026, driverNumber: 1, lapNumber: 2, dateStart: "2026-11-22T04:01:32Z", lapDuration: 89 },
        { sessionKey: 302, season: 2026, driverNumber: 12, lapNumber: 1, dateStart: "2026-11-22T04:00:00Z", lapDuration: 91 },
        { sessionKey: 302, season: 2026, driverNumber: 12, lapNumber: 2, dateStart: "2026-11-22T04:01:31Z", lapDuration: 92 },
      ],
      results: [
        { sessionKey: 302, season: 2026, driverNumber: 1, position: 1, numberOfLaps: 2, durationSec: 181 },
        { sessionKey: 302, season: 2026, driverNumber: 12, position: 2, numberOfLaps: 2, gapToLeader: "2.000" },
        // Sprint Qualifying has results only (no starting_grid rows) -> qualifying_order fallback
        { sessionKey: 303, season: 2026, driverNumber: 12, position: 1 },
        { sessionKey: 303, season: 2026, driverNumber: 1, position: 2 },
        { sessionKey: 304, season: 2026, driverNumber: 12, position: 1, numberOfLaps: 15 },
        { sessionKey: 304, season: 2026, driverNumber: 1, position: 2, numberOfLaps: 15 },
      ],
      startingGrid: [
        { sessionKey: 301, season: 2026, driverNumber: 12, position: 6 },
        { sessionKey: 301, season: 2026, driverNumber: 1, position: 1 },
      ],
    });
    try {
      const app = createApp({ dbPath, sessionsDbPath: sessions.dbPath, ttfDbPath });

      const raceRes = await app.handle(new Request("http://test/api/weekend/302/race"));
      expect(raceRes.status).toBe(200);
      const race = (await raceRes.json()) as {
        gridSource: string;
        sessionFastestLap: { driverAbbr: string } | null;
        drivers: { driverAbbr: string; gridPosition: number; gridDelta: number }[];
      };
      expect(race.gridSource).toBe("starting_grid");
      expect(race.drivers[0]!.driverAbbr).toBe("VER");
      expect(race.drivers[0]!.gridPosition).toBe(1);
      expect(race.drivers[0]!.gridDelta).toBe(0);
      expect(race.drivers[1]!.driverAbbr).toBe("ANT");
      expect(race.drivers[1]!.gridPosition).toBe(6);
      expect(race.drivers[1]!.gridDelta).toBe(4);
      expect(race.sessionFastestLap?.driverAbbr).toBe("VER");

      // Memoized repeat request returns identical payload.
      const raceRes2 = await app.handle(new Request("http://test/api/weekend/302/race"));
      expect(raceRes2.status).toBe(200);
      expect(await raceRes2.json()).toEqual(race);

      // Sprint uses Sprint Qualifying results fallback when starting_grid is empty.
      const sprintRes = await app.handle(new Request("http://test/api/weekend/304/race"));
      expect(sprintRes.status).toBe(200);
      const sprint = (await sprintRes.json()) as { gridSource: string; drivers: { driverAbbr: string; gridPosition: number }[] };
      expect(sprint.gridSource).toBe("qualifying_order");
      expect(sprint.drivers[0]!.driverAbbr).toBe("ANT");
      expect(sprint.drivers[0]!.gridPosition).toBe(1);

      expect((await app.handle(new Request("http://test/api/weekend/abc/race"))).status).toBe(400);
      expect((await app.handle(new Request("http://test/api/weekend/99999/race"))).status).toBe(404);

      const unavailableApp = createApp({ dbPath, sessionsDbPath: `${dbPath}.missing.sqlite`, ttfDbPath });
      expect((await unavailableApp.handle(new Request("http://test/api/weekend/302/race"))).status).toBe(503);
    } finally {
      sessions.cleanup();
    }
  });
});
