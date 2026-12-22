import { describe, expect, test } from "bun:test";
import { buildRaceFuelProfile } from "../engine/longRun";
import { FALLBACK_TEAM_COLOR, teamColor, teamColorByName } from "../web/theme/teams";
import {
  assignTeammateDash,
  buildNeutralizationBands,
  buildRaceFuelTrendSeries,
  compoundColorVar,
  compoundShort,
  computeFuelAnchorLapSec,
  formatDeltaSec,
  formatGridDelta,
  formatLapSec,
  formatPitLossLabel,
  formatPitLossMethod,
  formatQualiGap,
  formatRaceDuration,
  formatRaceGap,
  formatRainCondition,
  formatSlopeSec,
  formatTempC,
  formatTempDeltaC,
  formatWeekendError,
  formatWindMs,
  getRaceSessions,
  neutralizationColorVar,
  pickDefaultH2hPair,
  pickDefaultPracticeSession,
  pickDefaultRaceDrivers,
  pickDefaultRaceSession,
  pickDefaultRound,
  pickDefaultStandingsIds,
  pickQualifyingSession,
  resolveAppModeFromSearch,
  type WeekendRoundSummary,
} from "../web/viewModel/weekend";

describe("web/viewModel/weekend", () => {
  test("compoundColorVar returns CSS tokens only and never raw hex", () => {
    for (const c of ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET", "UNKNOWN", null]) {
      const val = compoundColorVar(c);
      expect(val.startsWith("var(--color-")).toBe(true);
      expect(val.includes("#")).toBe(false);
    }
    expect(compoundShort("SOFT")).toBe("S");
    expect(compoundShort("MEDIUM")).toBe("M");
    expect(compoundShort("HARD")).toBe("H");
    expect(compoundShort("INTERMEDIATE")).toBe("I");
    expect(compoundShort("WET")).toBe("W");
  });

  test("time and delta formatters", () => {
    expect(formatLapSec(93.893)).toBe("1:33.893");
    expect(formatLapSec(28.412)).toBe("28.412");
    expect(formatLapSec(null)).toBe("—");
    expect(formatDeltaSec(0.142)).toBe("+0.142s");
    expect(formatDeltaSec(-0.05)).toBe("-0.050s");
    expect(formatDeltaSec(0)).toBe("0.000s");
    expect(formatSlopeSec(0.0423)).toBe("+0.042 s/lap");
    expect(formatSlopeSec(-0.01)).toBe("-0.010 s/lap");
    expect(formatGridDelta(-5)).toEqual({ text: "-5", tone: "red" });
    expect(formatGridDelta(2)).toEqual({ text: "+2", tone: "green" });
    expect(formatGridDelta(0)).toEqual({ text: "0", tone: "muted" });
    expect(formatGridDelta(null)).toEqual({ text: "—", tone: "muted" });
  });

  test("teamColorByName maps all 11 2026 OpenF1 team names", () => {
    expect(teamColorByName("McLaren")).toBe(teamColor("mclaren"));
    expect(teamColorByName("Mercedes")).toBe(teamColor("mercedes"));
    expect(teamColorByName("Red Bull Racing")).toBe(teamColor("red_bull"));
    expect(teamColorByName("Ferrari")).toBe(teamColor("ferrari"));
    expect(teamColorByName("Williams")).toBe(teamColor("williams"));
    expect(teamColorByName("Racing Bulls")).toBe(teamColor("rb"));
    expect(teamColorByName("Aston Martin")).toBe(teamColor("aston_martin"));
    expect(teamColorByName("Haas F1 Team")).toBe(teamColor("haas"));
    expect(teamColorByName("Audi")).toBe(teamColor("audi"));
    expect(teamColorByName("Alpine")).toBe(teamColor("alpine"));
    expect(teamColorByName("Cadillac")).toBe(teamColor("cadillac"));
    expect(teamColorByName("Unknown Team")).toBe(FALLBACK_TEAM_COLOR);
  });

  test("default round/session pickers prefer latest round and FP2", () => {
    const mkSess = (sessionKey: number, sessionType: string) => ({
      sessionKey,
      season: 2026,
      round: 21,
      raceName: "Las Vegas GP",
      circuitId: "vegas",
      circuitName: "Las Vegas",
      circuitShortName: "Las Vegas",
      location: "Las Vegas",
      countryName: "USA",
      meetingKey: 1300,
      sessionType,
      sessionName: sessionType,
      dateStart: "2026-11-20T00:00:00Z",
      dateEnd: null,
      isFinal: true,
      fetchedAt: "2026-12-21T00:00:00Z",
    });
    const rounds: WeekendRoundSummary[] = [
      { season: 2026, round: 1, raceName: "R1", circuitId: "a", circuitName: "A", location: "A", countryName: "A", sessions: [mkSess(1, "FP1")] },
      { season: 2026, round: 21, raceName: "R21", circuitId: "v", circuitName: "V", location: "V", countryName: "V", sessions: [mkSess(2, "FP1"), mkSess(3, "FP2"), mkSess(4, "FP3"), mkSess(5, "Qualifying")] },
    ];
    const r = pickDefaultRound(rounds);
    expect(r?.round).toBe(21);
    expect(pickDefaultPracticeSession(r)?.sessionType).toBe("FP2");
    expect(pickQualifyingSession(r)?.sessionType).toBe("Qualifying");
  });

  test("resolveAppModeFromSearch reads mode query param", () => {
    expect(resolveAppModeFromSearch("")).toBe("title");
    expect(resolveAppModeFromSearch("?mode=title")).toBe("title");
    expect(resolveAppModeFromSearch("?mode=weekend")).toBe("weekend");
  });

  test("race viewModel helpers handle sessions, durations, gaps, bands, and teammate dashes", () => {
    const mkSess = (sessionKey: number, sessionType: string) => ({
      sessionKey,
      season: 2026,
      round: 5,
      raceName: "Test GP",
      circuitId: "test",
      circuitName: "Test",
      circuitShortName: "Test",
      location: "Test",
      countryName: "Test",
      meetingKey: 100,
      sessionType,
      sessionName: sessionType,
      dateStart: "2026-05-01T00:00:00Z",
      dateEnd: null,
      isFinal: true,
      fetchedAt: "2026-12-21T00:00:00Z",
    });
    const round: WeekendRoundSummary = {
      season: 2026,
      round: 5,
      raceName: "Test GP",
      circuitId: "test",
      circuitName: "Test",
      location: "Test",
      countryName: "Test",
      sessions: [mkSess(10, "Sprint"), mkSess(11, "Race")],
    };
    expect(getRaceSessions(round).map((s) => s.sessionType)).toEqual(["Race", "Sprint"]);
    expect(pickDefaultRaceSession(round)?.sessionType).toBe("Race");

    expect(formatRaceDuration(5423.456)).toBe("1:30:23.456");
    expect(formatRaceDuration(95.12)).toBe("1:35.120");
    expect(formatRaceDuration(null)).toBe("—");

    expect(
      formatRaceGap({ position: 1, status: "FIN", gapToLeader: null, durationSec: 5423.456, lapsCompleted: 58 }, 58),
    ).toBe("1:30:23.456");
    expect(
      formatRaceGap({ position: 2, status: "FIN", gapToLeader: "4.123", durationSec: null, lapsCompleted: 58 }, 58),
    ).toBe("+4.123s");
    expect(
      formatRaceGap({ position: 18, status: "FIN", gapToLeader: "+1 LAP", durationSec: null, lapsCompleted: 57 }, 58),
    ).toBe("+1 LAP");
    expect(
      formatRaceGap({ position: null, status: "DNF", gapToLeader: null, durationSec: null, lapsCompleted: 20 }, 58),
    ).toBe("DNF");

    expect(neutralizationColorVar("RED")).toBe("var(--color-red)");
    expect(neutralizationColorVar("SC")).toBe("var(--color-yellow)");
    expect(neutralizationColorVar("VSC")).toBe("var(--color-orange)");

    const bands = buildNeutralizationBands([{ type: "SC", startLap: 10, endLap: 12 }]);
    expect(bands[0]!.label).toBe("SC");
    expect(bands[0]!.xStart).toBeCloseTo(9.6);
    expect(bands[0]!.xEnd).toBeCloseTo(12.4);

    const dashed = assignTeammateDash([
      { driverNumber: 1, teamName: "Red Bull" },
      { driverNumber: 4, teamName: "McLaren" },
      { driverNumber: 22, teamName: "red bull" },
    ]);
    expect([...dashed]).toEqual([22]);

    const picked = pickDefaultRaceDrivers(
      [1, 2, 3, 4, 5, 6].map((n) => ({ driverNumber: n })) as never,
      "podium",
    );
    expect(picked).toEqual([1, 2, 3]);
  });

  test("weather and season viewModel formatters & pickers", () => {
    expect(formatTempC(28.44)).toBe("28.4°C");
    expect(formatTempC(null)).toBe("—");
    expect(formatTempDeltaC(2.1)).toEqual({ text: "▲ +2.1°C", tone: "red" });
    expect(formatTempDeltaC(-1.4)).toEqual({ text: "▼ -1.4°C", tone: "green" });
    expect(formatTempDeltaC(0.01)).toEqual({ text: "● 0.0°C", tone: "muted" });
    expect(formatWindMs(3.44)).toBe("3.4 m/s");
    expect(formatRainCondition({ hasRain: false, rainSampleCount: 0, rainShare: 0, condition: "dry" }).label).toBe("Dry");
    expect(formatRainCondition({ hasRain: true, rainSampleCount: 2, rainShare: 0.25, condition: "mixed" }).tone).toBe("yellow");
    expect(formatRainCondition({ hasRain: true, rainSampleCount: 8, rainShare: 0.8, condition: "wet" }).tone).toBe("wet");
    expect(formatQualiGap(-0.142, -0.16)).toBe("-0.142s (-0.16%)");
    expect(formatQualiGap(null, null)).toBe("—");

    expect(
      pickDefaultStandingsIds(
        ["A", "B", "C", "D", "E", "F"].map((id) => ({ id })) as never,
        "top5",
      ),
    ).toEqual(["A", "B", "C", "D", "E"]);

    expect(
      pickDefaultH2hPair({
        season: 2026,
        totalRounds: 1,
        drivers: [],
        teammatePairs: [
          {
            teamName: "Mercedes",
            driverA: "ANT",
            driverB: "RUS",
            fullNameA: "ANT",
            fullNameB: "RUS",
            sharedTeamRounds: 1,
            isPrimaryForTeam: true,
            qualiWinsA: 1,
            qualiWinsB: 0,
            qualiMedianGapSec: -0.2,
            qualiMedianGapPct: -0.2,
            raceWinsA: 1,
            raceWinsB: 0,
            raceBothDnf: 0,
            pointsA: 25,
            pointsB: 18,
          },
        ],
      }),
    ).toEqual(["ANT", "RUS"]);
  });

  test("computeFuelAnchorLapSec and buildRaceFuelTrendSeries anchor and build reference curve", () => {
    const fuel = buildRaceFuelProfile({ sessionType: "Race", totalLaps: 10 });
    const drivers = [
      {
        laps: [
          { lap: 1, isCleanRacingLap: false, lapDurationSec: 98 },
          { lap: 2, isCleanRacingLap: true, lapDurationSec: 92.0 },
          { lap: 3, isCleanRacingLap: true, lapDurationSec: 91.9 },
          { lap: 4, isCleanRacingLap: true, lapDurationSec: 92.1 },
        ],
      },
    ] as never;

    const anchor = computeFuelAnchorLapSec(drivers, fuel.fuelPerLapSec);
    expect(anchor).not.toBeNull();
    expect(anchor!).toBeGreaterThan(92.0);

    const series = buildRaceFuelTrendSeries(fuel, anchor);
    expect(series).not.toBeNull();
    expect(series!.isReference).toBe(true);
    expect(series!.dashed).toBe(true);
    expect(series!.points.length).toBe(10);
    expect(series!.points[9]!.y).toBeLessThan(series!.points[0]!.y);
    expect(series!.points[0]!.detail).toContain("838 kg");
    expect(series!.label).toContain("Est.");

    expect(computeFuelAnchorLapSec([{ laps: [] }] as never, fuel.fuelPerLapSec)).toBeNull();
    expect(buildRaceFuelTrendSeries(fuel, null)).toBeNull();
  });

  test("formats Weekend pit-loss enums, labels, and HTTP errors in plain language", () => {
    expect(formatPitLossMethod("net_race_loss")).toBe("Net race pit loss");
    expect(formatPitLossMethod("lane_duration")).toBe("Pit-lane duration");
    expect(formatPitLossMethod("none")).toBe("No pit-loss sample");
    expect(formatPitLossMethod("custom_method")).toBe("custom method");
    expect(formatPitLossLabel("2026 race (same-season test)")).toBe("2026 race (same-season race)");
    expect(formatPitLossLabel("2025 reference")).toBe("2025 reference");
    expect(formatWeekendError("HTTP 500")).toBe("Server error (HTTP 500). Try again.");
    expect(formatWeekendError("HTTP 503")).toBe("Session database unavailable (HTTP 503).");
    expect(formatWeekendError("HTTP 404")).toBe("Session data not found (HTTP 404).");
    expect(formatWeekendError(null)).toBe("Could not load session data. Try again.");
  });
});
