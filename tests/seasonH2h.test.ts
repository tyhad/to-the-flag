import { describe, expect, test } from "bun:test";
import { buildSeasonH2hCatalog, computeDriverH2h } from "../engine/seasonH2h";
import type { SeasonOverviewDataset, SeasonSessionResultInput } from "../engine/weekendTypes";

function row(
  overrides: Partial<SeasonSessionResultInput> & {
    round: number;
    sessionType: SeasonSessionResultInput["sessionType"];
    driverAbbr: string;
    teamName: string;
  },
): SeasonSessionResultInput {
  return {
    sessionKey: overrides.round * 10 + (overrides.sessionType === "Qualifying" ? 1 : overrides.sessionType === "Race" ? 2 : overrides.sessionType === "Sprint Qualifying" ? 3 : 4),
    raceName: `Round ${overrides.round} GP`,
    driverNumber: overrides.driverAbbr === "VER" ? 1 : overrides.driverAbbr === "HAD" ? 6 : overrides.driverAbbr === "LAW" ? 30 : 12,
    fullName: overrides.driverAbbr,
    position: null,
    gridPosition: null,
    points: 0,
    dnf: false,
    dns: false,
    dsq: false,
    q1Sec: null,
    q2Sec: null,
    q3Sec: null,
    bestLapSec: null,
    ...overrides,
  };
}

function makeSwapDataset(): SeasonOverviewDataset {
  return {
    season: 2026,
    sessions: [
      { sessionKey: 11, round: 1, raceName: "R1 GP", sessionType: "Qualifying", dateStart: "2026-03-01T00:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 12, round: 1, raceName: "R1 GP", sessionType: "Race", dateStart: "2026-03-02T00:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 13, round: 1, raceName: "R1 GP", sessionType: "Sprint Qualifying", dateStart: "2026-02-28T00:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 14, round: 1, raceName: "R1 GP", sessionType: "Sprint", dateStart: "2026-02-28T12:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 21, round: 2, raceName: "R2 GP", sessionType: "Qualifying", dateStart: "2026-03-08T00:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 22, round: 2, raceName: "R2 GP", sessionType: "Race", dateStart: "2026-03-09T00:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 31, round: 3, raceName: "R3 GP", sessionType: "Qualifying", dateStart: "2026-03-15T00:00:00Z", isFinal: true, fetchedAt: "t" },
      { sessionKey: 32, round: 3, raceName: "R3 GP", sessionType: "Race", dateStart: "2026-03-16T00:00:00Z", isFinal: true, fetchedAt: "t" },
    ],
    results: [
      // R1: VER & HAD teammates at Red Bull; LAW at Racing Bulls.
      // Q3 shared: VER 89.0 vs HAD 89.2 (-0.2s)
      row({ round: 1, sessionType: "Qualifying", driverAbbr: "VER", teamName: "Red Bull Racing", position: 1, q1Sec: 90.0, q2Sec: 89.5, q3Sec: 89.0 }),
      row({ round: 1, sessionType: "Qualifying", driverAbbr: "HAD", teamName: "Red Bull Racing", position: 3, q1Sec: 90.5, q2Sec: 89.8, q3Sec: 89.2 }),
      row({ round: 1, sessionType: "Qualifying", driverAbbr: "LAW", teamName: "Racing Bulls", position: 12, q1Sec: 90.9, q2Sec: 90.4 }),
      // Sprint Q & Sprint: HAD beats VER in SQ, VER beats HAD in Sprint
      row({ round: 1, sessionType: "Sprint Qualifying", driverAbbr: "VER", teamName: "Red Bull Racing", position: 4 }),
      row({ round: 1, sessionType: "Sprint Qualifying", driverAbbr: "HAD", teamName: "Red Bull Racing", position: 2 }),
      row({ round: 1, sessionType: "Sprint", driverAbbr: "VER", teamName: "Red Bull Racing", position: 1, points: 8 }),
      row({ round: 1, sessionType: "Sprint", driverAbbr: "HAD", teamName: "Red Bull Racing", position: 3, points: 6 }),
      // Race: VER P1, HAD DNF -> VER wins duel
      row({ round: 1, sessionType: "Race", driverAbbr: "VER", teamName: "Red Bull Racing", position: 1, gridPosition: 1, points: 25 }),
      row({ round: 1, sessionType: "Race", driverAbbr: "HAD", teamName: "Red Bull Racing", position: null, gridPosition: 3, dnf: true }),
      row({ round: 1, sessionType: "Race", driverAbbr: "LAW", teamName: "Racing Bulls", position: 10, gridPosition: 12, points: 1 }),

      // R2: VER & HAD teammates at Red Bull.
      // Highest shared phase is Q2 (VER reached Q3, HAD eliminated in Q2).
      row({ round: 2, sessionType: "Qualifying", driverAbbr: "VER", teamName: "Red Bull Racing", position: 2, q1Sec: 80.0, q2Sec: 79.5, q3Sec: 79.0 }),
      row({ round: 2, sessionType: "Qualifying", driverAbbr: "HAD", teamName: "Red Bull Racing", position: 11, q1Sec: 80.3, q2Sec: 80.0 }),
      row({ round: 2, sessionType: "Qualifying", driverAbbr: "LAW", teamName: "Racing Bulls", position: 14, q1Sec: 80.6, q2Sec: 80.4 }),
      // Both DNF -> counted in bothDnf, not as a win
      row({ round: 2, sessionType: "Race", driverAbbr: "VER", teamName: "Red Bull Racing", position: null, gridPosition: 2, dnf: true }),
      row({ round: 2, sessionType: "Race", driverAbbr: "HAD", teamName: "Red Bull Racing", position: null, gridPosition: 11, dsq: true }),
      row({ round: 2, sessionType: "Race", driverAbbr: "LAW", teamName: "Racing Bulls", position: 8, gridPosition: 14, points: 4 }),

      // R3: Mid-season swap — LAW moves to Red Bull alongside VER; HAD absent.
      // Uses bestLapSec fallback since q1/q2/q3 are null.
      row({ round: 3, sessionType: "Qualifying", driverAbbr: "VER", teamName: "Red Bull Racing", position: 1, bestLapSec: 100.0 }),
      row({ round: 3, sessionType: "Qualifying", driverAbbr: "LAW", teamName: "Red Bull Racing", position: 4, bestLapSec: 100.5 }),
      row({ round: 3, sessionType: "Race", driverAbbr: "VER", teamName: "Red Bull Racing", position: 2, gridPosition: 1, points: 18 }),
      row({ round: 3, sessionType: "Race", driverAbbr: "LAW", teamName: "Red Bull Racing", position: 5, gridPosition: 4, points: 10 }),
    ],
  };
}

describe("engine/seasonH2h", () => {
  test("compares highest shared qualifying phase, separates sprint, and handles DNF/DSQ", () => {
    const ds = makeSwapDataset();
    const h2h = computeDriverH2h(ds, "VER", "HAD");
    expect(h2h).not.toBeNull();
    expect(h2h!.sharedRounds).toBe(2);
    expect(h2h!.sameTeamRounds).toBe(2);

    // Quali duel: VER 2-0 HAD; R1 uses Q3 (-0.2s), R2 uses Q2 (-0.5s).
    expect(h2h!.qualifying.winsA).toBe(2);
    expect(h2h!.qualifying.winsB).toBe(0);
    expect(h2h!.rounds[0]!.qualiPhase).toBe("Q3");
    expect(h2h!.rounds[0]!.qualiGapSec).toBeCloseTo(-0.2, 4);
    expect(h2h!.rounds[1]!.qualiPhase).toBe("Q2");
    expect(h2h!.rounds[1]!.qualiGapSec).toBeCloseTo(-0.5, 4);
    expect(h2h!.qualifying.medianGapSec).toBeCloseTo(-0.35, 4);
    expect(h2h!.qualifying.meanGapSec).toBeCloseTo(-0.35, 4);
    expect(h2h!.qualifying.gapSamples).toBe(2);
    expect(h2h!.qualifying.medianGapPct).toBeLessThan(0);

    // Sprint Q separated from GP Qualifying poles.
    expect(h2h!.driverA.poles).toBe(2);
    expect(h2h!.sprintQualifying.winsA).toBe(0);
    expect(h2h!.sprintQualifying.winsB).toBe(1);
    expect(h2h!.sprint.winsA).toBe(1);
    expect(h2h!.sprint.winsB).toBe(0);

    // Race duel: R1 VER wins (HAD DNF), R2 bothDnf (DNF + DSQ).
    expect(h2h!.race.winsA).toBe(1);
    expect(h2h!.race.winsB).toBe(0);
    expect(h2h!.race.bothDnf).toBe(1);
    expect(h2h!.race.total).toBe(2);

    // Season stats: VER points = 25 + 8 + 18 = 51.
    expect(h2h!.driverA.points).toBe(51);
    expect(h2h!.driverA.dnfs).toBe(1);
    expect(h2h!.driverB.dnfs).toBe(1);
    expect(h2h!.driverB.dsq).toBe(1);
  });

  test("handles mid-season swaps with sameTeamOnly and teamFilter", () => {
    const ds = makeSwapDataset();

    const allShared = computeDriverH2h(ds, "VER", "LAW");
    expect(allShared!.sharedRounds).toBe(3);
    expect(allShared!.sameTeamRounds).toBe(1);

    const sameTeam = computeDriverH2h(ds, "VER", "LAW", { sameTeamOnly: true, teamFilter: "Red Bull Racing" });
    expect(sameTeam!.sharedRounds).toBe(1);
    expect(sameTeam!.rounds[0]!.round).toBe(3);
    expect(sameTeam!.rounds[0]!.qualiPhase).toBe("best");
    expect(sameTeam!.rounds[0]!.qualiGapSec).toBeCloseTo(-0.5, 4);

    const catalog = buildSeasonH2hCatalog(ds);
    expect(catalog.drivers.map((d) => d.driverAbbr)).toEqual(["VER", "LAW", "HAD"]);

    const primaryRb = catalog.teammatePairs.find((p) => p.teamName === "Red Bull Racing" && p.isPrimaryForTeam);
    expect(primaryRb?.driverA).toBe("VER");
    expect(primaryRb?.driverB).toBe("HAD");
    expect(primaryRb?.sharedTeamRounds).toBe(2);

    const subRb = catalog.teammatePairs.find((p) => p.teamName === "Red Bull Racing" && !p.isPrimaryForTeam);
    expect(subRb?.driverA).toBe("VER");
    expect(subRb?.driverB).toBe("LAW");
    expect(subRb?.sharedTeamRounds).toBe(1);
  });

  test("returns null when comparing identical or missing drivers", () => {
    const ds = makeSwapDataset();
    expect(computeDriverH2h(ds, "VER", "VER")).toBeNull();
    expect(computeDriverH2h(ds, "VER", "ZZZ")).toBeNull();
  });
});
