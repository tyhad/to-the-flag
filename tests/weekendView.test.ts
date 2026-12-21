import { describe, expect, test } from "bun:test";
import { FALLBACK_TEAM_COLOR, teamColor, teamColorByName } from "../web/theme/teams";
import {
  compoundColorVar,
  compoundShort,
  formatDeltaSec,
  formatGridDelta,
  formatLapSec,
  formatSlopeSec,
  pickDefaultPracticeSession,
  pickDefaultRound,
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
});
