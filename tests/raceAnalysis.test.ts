import { describe, expect, test } from "bun:test";
import { buildRaceFuelProfile, DEFAULT_DRY_CAR_MASS_KG } from "../engine/longRun";
import { analyzeRaceSession, extractRaceNeutralizations } from "../engine/raceAnalysis";
import type { SessionBundle, SessionLap } from "../engine/weekendTypes";

function isoAt(baseSec: number): string {
  const hrs = Math.floor(baseSec / 3600);
  const mins = Math.floor((baseSec % 3600) / 60);
  const secs = baseSec % 60;
  const whole = Math.floor(secs);
  const ms = Math.round((secs - whole) * 1000);
  return `2026-11-22T${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(ms).padStart(3, "0")}Z`;
}

function makeBaseBundle(overrides: Partial<SessionBundle> = {}): SessionBundle {
  return {
    session: {
      sessionKey: 9001,
      season: 2026,
      round: 21,
      raceName: "Las Vegas Grand Prix",
      circuitId: "vegas",
      circuitName: "Las Vegas Strip Circuit",
      circuitShortName: "Las Vegas",
      location: "Las Vegas",
      countryName: "United States",
      meetingKey: 1300,
      sessionType: "Race",
      sessionName: "Race",
      dateStart: "2026-11-22T06:00:00Z",
      dateEnd: "2026-11-22T07:45:00Z",
      isFinal: true,
      fetchedAt: "2026-12-21T00:00:00Z",
    },
    drivers: [
      { driverNumber: 1, driverAbbr: "VER", fullName: "Max Verstappen", teamName: "Red Bull Racing", teamColour: null, countryCode: "NED" },
      { driverNumber: 12, driverAbbr: "ANT", fullName: "Kimi Antonelli", teamName: "Mercedes", teamColour: null, countryCode: "ITA" },
      { driverNumber: 16, driverAbbr: "LEC", fullName: "Charles Leclerc", teamName: "Ferrari", teamColour: null, countryCode: "MON" },
      { driverNumber: 4, driverAbbr: "NOR", fullName: "Lando Norris", teamName: "McLaren", teamColour: null, countryCode: "GBR" },
    ],
    laps: [],
    stints: [],
    pits: [],
    weather: [],
    raceControl: [],
    results: [],
    startingGrid: [],
    ...overrides,
  };
}

describe("extractRaceNeutralizations", () => {
  test("detects VSC before SC, RED flags, and merges contiguous spans", () => {
    const spans = extractRaceNeutralizations(
      [
        { date: "2026-11-22T06:05:00Z", lapNumber: 3, driverNumber: null, category: "Flag", flag: "RED", scope: "Track", sector: null, qualifyingPhase: null, message: "RED FLAG" },
        { date: "2026-11-22T06:25:00Z", lapNumber: 4, driverNumber: null, category: "Flag", flag: "GREEN", scope: "Track", sector: null, qualifyingPhase: null, message: "GREEN LIGHT - PIT EXIT OPEN" },
        { date: "2026-11-22T06:40:00Z", lapNumber: 10, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "VIRTUAL SAFETY CAR DEPLOYED" },
        { date: "2026-11-22T06:43:00Z", lapNumber: 11, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "VSC ENDING" },
        { date: "2026-11-22T07:00:00Z", lapNumber: 20, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "SAFETY CAR DEPLOYED" },
        { date: "2026-11-22T07:06:00Z", lapNumber: 23, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "SAFETY CAR IN THIS LAP" },
      ],
      30,
    );

    expect(spans).toEqual([
      { type: "RED", startLap: 3, endLap: 3 },
      { type: "VSC", startLap: 10, endLap: 11 },
      { type: "SC", startLap: 20, endLap: 23 },
    ]);
  });

  test("returns empty for green race", () => {
    expect(extractRaceNeutralizations([], 50)).toEqual([]);
  });

  test("ignores CHEQUERED FLAG and steward RED FLAG INFRINGEMENT messages", () => {
    const spans = extractRaceNeutralizations(
      [
        { date: "2026-11-22T06:20:00Z", lapNumber: 12, driverNumber: null, category: "Other", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "FIA STEWARDS: INCIDENT INVOLVING CAR 6 NOTED - RED FLAG INFRINGEMENT" },
        { date: "2026-11-22T07:45:00Z", lapNumber: 50, driverNumber: null, category: "Flag", flag: "CHEQUERED", scope: "Track", sector: null, qualifyingPhase: null, message: "CHEQUERED FLAG" },
      ],
      50,
    );
    expect(spans).toEqual([]);
  });
});

describe("analyzeRaceSession", () => {
  test("reconstructs Lap 1 with null dateStart/lapDuration, overtakes, gaps, gridDelta, fastest lap, and stints", () => {
    const t0 = 6 * 3600;
    // VER starts P2, finishes P1; overtakes ANT on Lap 3.
    // ANT starts P1, finishes P2.
    // LEC starts P3, DNFs after Lap 2.
    // NOR is DNS.
    const verTimes = [92, 90, 88, 90, 89]; // Lap 1 null in OpenF1, Lap 2..5 durations
    const antTimes = [91, 90, 91, 90, 90];

    const verStarts = [t0, t0 + 92, t0 + 182, t0 + 270, t0 + 360];
    const antStarts = [t0, t0 + 91, t0 + 181, t0 + 272, t0 + 362];

    const laps: SessionLap[] = [
      // OpenF1 quirk: Lap 1 has null dateStart & lapDuration, resolved via Lap 2 dateStart.
      { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: null, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
      { driverNumber: 12, lapNumber: 1, dateStart: null, lapDuration: null, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
      { driverNumber: 16, lapNumber: 1, dateStart: null, lapDuration: null, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
      // Corrupt ultra-short lap on Lap 2 for LEC (must NOT win fastest lap).
      { driverNumber: 16, lapNumber: 2, dateStart: isoAt(t0 + 95), lapDuration: 18.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
    ];

    for (let i = 1; i < 5; i++) {
      laps.push({
        driverNumber: 1,
        lapNumber: i + 1,
        dateStart: isoAt(verStarts[i]!),
        lapDuration: verTimes[i]!,
        durationSector1: 28,
        durationSector2: 30,
        durationSector3: verTimes[i]! - 58,
        isPitOutLap: i === 3,
        i1Speed: null,
        i2Speed: null,
        stSpeed: null,
      });
      laps.push({
        driverNumber: 12,
        lapNumber: i + 1,
        dateStart: isoAt(antStarts[i]!),
        lapDuration: antTimes[i]!,
        durationSector1: 28,
        durationSector2: 31,
        durationSector3: antTimes[i]! - 59,
        isPitOutLap: false,
        i1Speed: null,
        i2Speed: null,
        stSpeed: null,
      });
    }

    const bundle = makeBaseBundle({
      laps,
      stints: [
        { driverNumber: 1, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 3, tyreAgeAtStart: 0 },
        { driverNumber: 1, stintNumber: 2, compound: "HARD", lapStart: 4, lapEnd: 5, tyreAgeAtStart: 0 },
        { driverNumber: 12, stintNumber: 1, compound: "SOFT", lapStart: 1, lapEnd: 5, tyreAgeAtStart: 2 },
        { driverNumber: 16, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 2, tyreAgeAtStart: 0 },
      ],
      pits: [
        { driverNumber: 1, lapNumber: 3, date: isoAt(t0 + 270), laneDuration: 21.4, stopDuration: 2.3 },
      ],
      raceControl: [
        { date: isoAt(t0 + 200), lapNumber: 3, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "VSC DEPLOYED" },
        { date: isoAt(t0 + 275), lapNumber: 3, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "VSC ENDING" },
      ],
      results: [
        { driverNumber: 1, position: 1, numberOfLaps: 5, points: 25, dnf: false, dns: false, dsq: false, durationSec: 449, gapToLeader: null, q1Sec: null, q2Sec: null, q3Sec: null },
        { driverNumber: 12, position: 2, numberOfLaps: 5, points: 18, dnf: false, dns: false, dsq: false, durationSec: 452, gapToLeader: "3.000", q1Sec: null, q2Sec: null, q3Sec: null },
        { driverNumber: 16, position: null, numberOfLaps: 2, points: 0, dnf: true, dns: false, dsq: false, durationSec: null, gapToLeader: null, q1Sec: null, q2Sec: null, q3Sec: null },
        { driverNumber: 4, position: null, numberOfLaps: 0, points: 0, dnf: false, dns: true, dsq: false, durationSec: null, gapToLeader: null, q1Sec: null, q2Sec: null, q3Sec: null },
      ],
    });

    const out = analyzeRaceSession(bundle, {
      startingGrid: [
        { driverNumber: 12, position: 1, lapDuration: null },
        { driverNumber: 1, position: 2, lapDuration: null },
        { driverNumber: 16, position: 3, lapDuration: null },
        { driverNumber: 4, position: 4, lapDuration: null },
      ],
      gridSource: "starting_grid",
    });

    expect(out.gridSource).toBe("starting_grid");
    expect(out.totalLaps).toBe(5);
    expect(out.isPreliminary).toBe(false);
    expect(out.neutralizations).toEqual([{ type: "VSC", startLap: 3, endLap: 3 }]);

    // Classification order: VER (FIN P1), ANT (FIN P2), LEC (DNF), NOR (DNS)
    expect(out.drivers.map((d) => d.driverAbbr)).toEqual(["VER", "ANT", "LEC", "NOR"]);

    const ver = out.drivers[0]!;
    const ant = out.drivers[1]!;
    const lec = out.drivers[2]!;
    const nor = out.drivers[3]!;

    expect(ver.gridDelta).toBe(1);
    expect(ant.gridDelta).toBe(-1);
    expect(lec.status).toBe("DNF");
    expect(lec.gridDelta).toBeNull();
    expect(nor.status).toBe("DNS");
    expect(nor.gridDelta).toBeNull();

    // Lap 0 = grid, Lap 1 resolved via Lap 2 dateStart.
    expect(ver.laps.find((l) => l.lap === 0)?.position).toBe(2);
    expect(ver.laps.find((l) => l.lap === 1)?.position).toBe(2);
    expect(ver.laps.find((l) => l.lap === 1)?.gapToLeaderSec).toBeCloseTo(1.0, 2);
    expect(ver.laps.find((l) => l.lap === 3)?.position).toBe(1);
    expect(ant.laps.find((l) => l.lap === 3)?.position).toBe(2);
    expect(ant.laps.find((l) => l.lap === 3)?.gapToLeaderSec).toBeCloseTo(2.0, 2);
    expect(ant.laps.find((l) => l.lap === 3)?.intervalToAheadSec).toBeCloseTo(2.0, 2);
    // Final lap (Lap 5) resolved via dateStart + lapDuration.
    expect(ant.laps.find((l) => l.lap === 5)?.gapToLeaderSec).toBeCloseTo(3.0, 2);

    // LEC line stops at Lap 2 (DNF), no fabricated points afterward.
    expect(lec.laps.filter((l) => l.lap > 2)).toEqual([]);

    // Fastest lap must ignore LEC's corrupt 18.0s lap and pick VER's Lap 3 (88s).
    expect(out.sessionFastestLap?.driverAbbr).toBe("VER");
    expect(out.sessionFastestLap?.lapNumber).toBe(3);
    expect(out.sessionFastestLap?.lapDurationSec).toBe(88);
    expect(ver.isSessionFastestLap).toBe(true);
    expect(ant.fastestLap?.gapToSessionFastestSec).toBeCloseTo(2.0, 2);

    // Post-race stints & pit stop metadata.
    expect(ver.pitCount).toBe(1);
    expect(ver.pits[0]).toMatchObject({
      stopNumber: 1,
      lapNumber: 3,
      laneDurationSec: 21.4,
      stopDurationSec: 2.3,
      compoundBefore: "MEDIUM",
      compoundAfter: "HARD",
      neutralization: "VSC",
    });
    expect(out.strategySummary.fastestPitStop?.driverAbbr).toBe("VER");
    expect(out.strategySummary.stopCountDistribution).toEqual([
      { stops: 0, count: 1 },
      { stops: 1, count: 1 },
    ]);
    expect(out.strategySummary.commonCompoundSequences).toEqual([
      { sequence: ["MEDIUM", "HARD"], count: 1 },
      { sequence: ["SOFT"], count: 1 },
    ]);
  });

  test("falls back to cumulative lapDuration when dateStart is absent", () => {
    const bundle = makeBaseBundle({
      drivers: [
        { driverNumber: 1, driverAbbr: "VER", fullName: "VER", teamName: "Red Bull", teamColour: null, countryCode: null },
        { driverNumber: 12, driverAbbr: "ANT", fullName: "ANT", teamName: "Mercedes", teamColour: null, countryCode: null },
      ],
      laps: [
        { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: 92, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 2, dateStart: null, lapDuration: 89, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 12, lapNumber: 1, dateStart: null, lapDuration: 90, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 12, lapNumber: 2, dateStart: null, lapDuration: 93, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
      ],
      results: [
        { driverNumber: 1, position: 1, numberOfLaps: 2, points: 25, dnf: false, dns: false, dsq: false, durationSec: 181, gapToLeader: null, q1Sec: null, q2Sec: null, q3Sec: null },
        { driverNumber: 12, position: 2, numberOfLaps: 2, points: 18, dnf: false, dns: false, dsq: false, durationSec: 183, gapToLeader: "2.000", q1Sec: null, q2Sec: null, q3Sec: null },
      ],
    });

    const out = analyzeRaceSession(bundle);
    expect(out.gridSource).toBe("none");
    const ver = out.drivers.find((d) => d.driverAbbr === "VER")!;
    const ant = out.drivers.find((d) => d.driverAbbr === "ANT")!;

    expect(ant.laps.find((l) => l.lap === 1)?.position).toBe(1);
    expect(ver.laps.find((l) => l.lap === 1)?.gapToLeaderSec).toBeCloseTo(2.0, 2);
    expect(ver.laps.find((l) => l.lap === 2)?.position).toBe(1);
    expect(ant.laps.find((l) => l.lap === 2)?.gapToLeaderSec).toBeCloseTo(2.0, 2);
  });

  test("marks isPreliminary when session.isFinal is false", () => {
    const base = makeBaseBundle();
    const out = analyzeRaceSession({
      ...base,
      session: { ...base.session, isFinal: false },
    });
    expect(out.isPreliminary).toBe(true);
    expect(out.fuelProfile.isEstimate).toBe(true);
    expect(out.fuelProfile.dryCarMassKg).toBe(DEFAULT_DRY_CAR_MASS_KG);
  });
});

describe("buildRaceFuelProfile", () => {
  test("computes GP Race estimated fuel burn and car weight decay from 838 kg to 768 kg", () => {
    const fp = buildRaceFuelProfile({ sessionType: "Race", totalLaps: 58 });
    expect(fp.isEstimate).toBe(true);
    expect(fp.label).toBe("Model estimate");
    expect(fp.dryCarMassKg).toBe(768);
    expect(fp.gpRaceLaps).toBe(58);
    expect(fp.startFuelKg).toBe(70);
    expect(fp.startMassKg).toBe(838);
    expect(fp.endMassKg).toBe(768);
    expect(fp.burnKgPerLap).toBeCloseTo(70 / 58, 2);
    expect(fp.fuelPerLapSec).toBeCloseTo(0.035 * (70 / 58), 4);
    expect(fp.laps.length).toBe(58);
    expect(fp.laps[0]).toEqual({ lap: 1, fuelRemainingKg: 70, carMassKg: 838, cumTimeDeltaSec: 0 });
    expect(fp.laps[57]!.carMassKg).toBeLessThan(fp.laps[0]!.carMassKg);
    expect(fp.laps[57]!.cumTimeDeltaSec).toBeLessThan(0);
    expect(fp.totalTimeGainSec).toBeGreaterThan(2);
  });

  test("scales Sprint starting fuel proportionally using GP race lap count", () => {
    const gp = buildRaceFuelProfile({ sessionType: "Race", totalLaps: 56 });
    const spr = buildRaceFuelProfile({ sessionType: "Sprint", totalLaps: 19, gpRaceLaps: 56 });
    expect(spr.burnKgPerLap).toBe(gp.burnKgPerLap);
    expect(spr.fuelPerLapSec).toBe(gp.fuelPerLapSec);
    expect(spr.startFuelKg).toBe(23.8);
    expect(spr.startMassKg).toBeLessThan(gp.startMassKg);
    expect(spr.laps.length).toBe(19);
    expect(spr.totalTimeGainSec).toBeLessThan(gp.totalTimeGainSec);
  });
});
