import { describe, expect, test } from "bun:test";
import { computeStandingsTrend } from "../engine/standingsTrend";
import type { SeasonOverviewDataset, SeasonSessionResultInput } from "../engine/weekendTypes";

function row(
  overrides: Partial<SeasonSessionResultInput> & {
    round: number;
    sessionType: "Race" | "Sprint";
    driverAbbr: string;
    teamName: string;
  },
): SeasonSessionResultInput {
  return {
    sessionKey: overrides.round * 10 + (overrides.sessionType === "Race" ? 2 : 4),
    raceName: `Round ${overrides.round} GP`,
    driverNumber: 1,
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

describe("engine/standingsTrend", () => {
  test("computes cumulative WDC/WCC points, countback ranks, gap to leader, and swap attribution", () => {
    const ds: SeasonOverviewDataset = {
      season: 2026,
      sessions: [
        { sessionKey: 12, round: 1, raceName: "R1 GP", sessionType: "Race", dateStart: "2026-03-02T00:00:00Z", isFinal: true, fetchedAt: "t" },
        { sessionKey: 24, round: 2, raceName: "R2 GP", sessionType: "Sprint", dateStart: "2026-03-08T00:00:00Z", isFinal: true, fetchedAt: "t" },
        { sessionKey: 22, round: 2, raceName: "R2 GP", sessionType: "Race", dateStart: "2026-03-09T00:00:00Z", isFinal: true, fetchedAt: "t" },
      ],
      results: [
        // R1: AAA P1 (25), BBB P2 (18), LAW (TeamB) P3 (15)
        row({ round: 1, sessionType: "Race", driverAbbr: "AAA", teamName: "TeamA", position: 1, points: 25 }),
        row({ round: 1, sessionType: "Race", driverAbbr: "BBB", teamName: "TeamA", position: 2, points: 18 }),
        row({ round: 1, sessionType: "Race", driverAbbr: "LAW", teamName: "TeamB", position: 3, points: 15 }),
        // R2 Sprint: BBB P1 (8) -> no GP countback win
        row({ round: 2, sessionType: "Sprint", driverAbbr: "BBB", teamName: "TeamA", position: 1, points: 8 }),
        row({ round: 2, sessionType: "Sprint", driverAbbr: "AAA", teamName: "TeamA", position: 2, points: 7 }),
        // R2 Race: AAA DNF (0), BBB P4 (12), LAW (moved to TeamA) P1 (25)
        // After R2: AAA = 32 (1 win), BBB = 38 (0 wins), LAW = 40 (1 win)
        row({ round: 2, sessionType: "Race", driverAbbr: "AAA", teamName: "TeamA", position: null, dnf: true, points: 0 }),
        row({ round: 2, sessionType: "Race", driverAbbr: "BBB", teamName: "TeamA", position: 4, points: 12 }),
        row({ round: 2, sessionType: "Race", driverAbbr: "LAW", teamName: "TeamA", position: 1, points: 25 }),
      ],
    };

    const res = computeStandingsTrend(ds);
    expect(res.rounds.length).toBe(2);
    expect(res.rounds[1]!.hasSprint).toBe(true);

    // Final WDC order: LAW (40) > BBB (38) > AAA (32)
    expect(res.drivers.map((d) => d.id)).toEqual(["LAW", "BBB", "AAA"]);
    expect(res.drivers[0]!.currentPoints).toBe(40);
    expect(res.drivers[0]!.wins).toBe(1);
    expect(res.drivers[0]!.podiums).toBe(2);
    expect(res.drivers[0]!.teamName).toBe("TeamA");
    expect(res.drivers[0]!.points[0]).toEqual({ round: 1, points: 15, roundPoints: 15, rank: 3, gapToLeader: 10 });
    expect(res.drivers[0]!.points[1]).toEqual({ round: 2, points: 40, roundPoints: 25, rank: 1, gapToLeader: 0 });
    expect(res.drivers[2]!.points[1]!.gapToLeader).toBe(8);

    // WCC attributes LAW's R1 (15 pts) to TeamB and R2 (25 pts) to TeamA.
    const teamA = res.constructors.find((c) => c.id === "TeamA")!;
    const teamB = res.constructors.find((c) => c.id === "TeamB")!;
    expect(teamA.currentPoints).toBe(25 + 18 + 8 + 7 + 12 + 25);
    expect(teamB.currentPoints).toBe(15);
    expect(teamA.points[0]!.roundPoints).toBe(43);
    expect(teamA.points[1]!.roundPoints).toBe(52);
  });

  test("breaks points ties using F1 GP race countback", () => {
    const ds: SeasonOverviewDataset = {
      season: 2026,
      sessions: [
        { sessionKey: 12, round: 1, raceName: "R1", sessionType: "Race", dateStart: "2026-03-01T00:00:00Z", isFinal: true, fetchedAt: "t" },
        { sessionKey: 22, round: 2, raceName: "R2", sessionType: "Race", dateStart: "2026-03-08T00:00:00Z", isFinal: true, fetchedAt: "t" },
      ],
      results: [
        // Both end on 25 points; ZZZ has 1 win + 0, AAA has P2 (18) + P6? Give 18 + 7 (sprint) -> ZZZ must win countback despite alphabetical ZZZ > AAA.
        row({ round: 1, sessionType: "Race", driverAbbr: "ZZZ", teamName: "T1", position: 1, points: 25 }),
        row({ round: 1, sessionType: "Race", driverAbbr: "AAA", teamName: "T2", position: 2, points: 18 }),
        row({ round: 2, sessionType: "Sprint", driverAbbr: "AAA", teamName: "T2", position: 2, points: 7 }),
        row({ round: 2, sessionType: "Race", driverAbbr: "AAA", teamName: "T2", position: 11, points: 0 }),
        row({ round: 2, sessionType: "Race", driverAbbr: "ZZZ", teamName: "T1", position: 12, points: 0 }),
      ],
    };

    const res = computeStandingsTrend(ds);
    expect(res.drivers.map((d) => d.id)).toEqual(["ZZZ", "AAA"]);
    expect(res.drivers[0]!.currentPoints).toBe(25);
    expect(res.drivers[1]!.currentPoints).toBe(25);
    expect(res.drivers[0]!.currentRank).toBe(1);
    expect(res.drivers[1]!.currentRank).toBe(2);
  });
});
