import { describe, expect, test } from "bun:test";
import { analyzeDegradation, linearRegression } from "../engine/degradation";
import { cleanSessionLaps, extractNeutralizedLaps, median, parseIsoUtcMs } from "../engine/laps";
import { analyzeLongRuns, fuelCorrectionPerLap } from "../engine/longRun";
import { estimateCircuitPitLoss } from "../engine/pitLoss";
import { analyzeQualifyingSession } from "../engine/qualifying";
import { estimatePreRaceStrategy } from "../engine/strategy";
import type { SessionBundle } from "../engine/weekendTypes";

function makeBundle(overrides: Partial<SessionBundle> = {}): SessionBundle {
  return {
    session: {
      sessionKey: 100,
      season: 2026,
      round: 1,
      raceName: "Test GP",
      circuitId: "test_track",
      circuitName: "Test Circuit",
      circuitShortName: "Test",
      location: "Test City",
      countryName: "Testland",
      meetingKey: 1,
      sessionType: "FP2",
      sessionName: "Practice 2",
      dateStart: "2026-03-06T05:00:00Z",
      dateEnd: "2026-03-06T06:00:00Z",
      isFinal: true,
      fetchedAt: "2026-03-06T12:00:00Z",
    },
    drivers: [
      { driverNumber: 1, driverAbbr: "VER", fullName: "Max Verstappen", teamName: "Red Bull", teamColour: null, countryCode: "NED" },
      { driverNumber: 12, driverAbbr: "ANT", fullName: "Kimi Antonelli", teamName: "Mercedes", teamColour: null, countryCode: "ITA" },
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

describe("engine/laps", () => {
  test("parseIsoUtcMs handles Z, offsets, and fractional seconds without Date ctor", () => {
    const a = parseIsoUtcMs("2026-11-21T04:00:00Z");
    const b = parseIsoUtcMs("2026-11-21T04:00:00+00:00");
    const c = parseIsoUtcMs("2026-11-21T06:00:00+02:00");
    expect(a).not.toBeNull();
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(parseIsoUtcMs("not-a-date")).toBeNull();
  });

  test("cleanSessionLaps filters out-laps, pit-in laps, SC/VSC laps, and >107% outliers", () => {
    const bundle = makeBundle({
      stints: [
        { driverNumber: 1, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 7, tyreAgeAtStart: 0 },
        { driverNumber: 1, stintNumber: 2, compound: "HARD", lapStart: 8, lapEnd: 10, tyreAgeAtStart: 0 },
      ],
      pits: [{ driverNumber: 1, lapNumber: 7, date: null, laneDuration: 22, stopDuration: 2.5 }],
      raceControl: [{ date: null, lapNumber: 4, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "SAFETY CAR DEPLOYED" }],
      laps: [
        { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: 95, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: true, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 2, dateStart: null, lapDuration: 90.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 3, dateStart: null, lapDuration: 90.1, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 4, dateStart: null, lapDuration: 115, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null }, // SC
        { driverNumber: 1, lapNumber: 5, dateStart: null, lapDuration: 90.2, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 6, dateStart: null, lapDuration: 105.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null }, // outlier
        { driverNumber: 1, lapNumber: 7, dateStart: null, lapDuration: 99.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null }, // pit-in
      ],
    });
    expect(extractNeutralizedLaps(bundle.raceControl).has(4)).toBe(true);
    const cleaned = cleanSessionLaps(bundle);
    expect(cleaned.laps.map((l) => l.lapNumber)).toEqual([2, 3, 5]);
    expect(cleaned.dropped).toEqual({ invalidTime: 0, pitLap: 2, neutralized: 1, outlier: 1 });
  });

  test("median computes odd and even lists", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
});

describe("engine/longRun and engine/degradation", () => {
  test("fuelCorrectionPerLap uses per-circuit formula", () => {
    const perLap = fuelCorrectionPerLap({ fuelEffectSecPerKg: 0.035, raceFuelKg: 70, raceLaps: 57 });
    expect(perLap).toBeCloseTo(0.042982, 5);
  });

  test("linearRegression recovers exact slope and intercept", () => {
    const reg = linearRegression([0, 1, 2, 3, 4], [90, 90.1, 90.2, 90.3, 90.4]);
    expect(reg).not.toBeNull();
    expect(reg!.slope).toBeCloseTo(0.1, 6);
    expect(reg!.intercept).toBeCloseTo(90.0, 6);
    expect(reg!.r2).toBeCloseTo(1.0, 6);
  });

  test("fuel correction increases measured degradation slope by fuelPerLapSec", () => {
    const rawSlope = 0.02;
    const bundle = makeBundle({
      stints: [{ driverNumber: 1, stintNumber: 1, compound: "MEDIUM", lapStart: 1, lapEnd: 7, tyreAgeAtStart: 0 }],
      laps: Array.from({ length: 7 }, (_, i) => ({
        driverNumber: 1,
        lapNumber: i + 1,
        dateStart: null,
        lapDuration: 90.0 + rawSlope * i,
        durationSector1: null,
        durationSector2: null,
        durationSector3: null,
        isPitOutLap: i === 0,
        i1Speed: null,
        i2Speed: null,
        stSpeed: null,
      })),
    });
    const fuel = { fuelEffectSecPerKg: 0.035, raceFuelKg: 70, raceLaps: 70 }; // 0.035 s/lap
    const lr = analyzeLongRuns(bundle, { minStintLaps: 5, fuel });
    expect(lr.label).toBe("Fuel-corrected (estimate)");
    expect(lr.stints.length).toBe(1);
    expect(lr.fuelPerLapSec).toBeCloseTo(0.035, 6);

    const deg = analyzeDegradation([bundle], { minStintLaps: 5, fuel });
    expect(deg.byCompound.length).toBe(1);
    expect(deg.byCompound[0]!.rawSlopeSecPerLap).toBeCloseTo(rawSlope, 5);
    expect(deg.byCompound[0]!.correctedSlopeSecPerLap).toBeCloseTo(rawSlope + 0.035, 5);
  });
});

describe("engine/qualifying", () => {
  test("computes ideal lap <= best lap, sector gaps, and grid penalty delta", () => {
    const bundle = makeBundle({
      session: { ...makeBundle().session, sessionType: "Qualifying", sessionName: "Qualifying" },
      results: [
        { driverNumber: 12, position: 1, numberOfLaps: 15, points: 0, dnf: false, dns: false, dsq: false, durationSec: 89.0, gapToLeader: "0", q1Sec: 90.0, q2Sec: 89.5, q3Sec: 89.0 },
        { driverNumber: 1, position: 2, numberOfLaps: 15, points: 0, dnf: false, dns: false, dsq: false, durationSec: 89.2, gapToLeader: "0.2", q1Sec: 90.1, q2Sec: 89.7, q3Sec: 89.2 },
      ],
      startingGrid: [
        { driverNumber: 1, position: 1, lapDuration: 89.2 },
        { driverNumber: 12, position: 6, lapDuration: 89.0 },
      ],
      laps: [
        { driverNumber: 12, lapNumber: 1, dateStart: null, lapDuration: 89.5, durationSector1: 29.0, durationSector2: 30.5, durationSector3: 30.0, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 12, lapNumber: 2, dateStart: null, lapDuration: 89.0, durationSector1: 29.2, durationSector2: 30.0, durationSector3: 29.8, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: 89.2, durationSector1: 29.1, durationSector2: 30.1, durationSector3: 30.0, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
      ],
    });
    const q = analyzeQualifyingSession(bundle);
    expect(q.hasOfficialGrid).toBe(true);
    expect(q.poleSec).toBe(89.0);
    expect(q.theoreticalBestSec).toBeCloseTo(29.0 + 30.0 + 29.8, 5);
    const ant = q.drivers[0]!;
    expect(ant.driverAbbr).toBe("ANT");
    expect(ant.idealLapSec).toBeCloseTo(29.0 + 30.0 + 29.8, 5);
    expect(ant.idealLapSec!).toBeLessThanOrEqual(ant.bestSec!);
    expect(ant.gridDelta).toBe(-5);
    const ver = q.drivers[1]!;
    expect(ver.gridDelta).toBe(1);
  });
});

describe("engine/pitLoss", () => {
  test("computes green-flag net race pit loss and excludes SC pits", () => {
    const pits = [
      { driverNumber: 1, lapNumber: 10, date: null, laneDuration: 22.0, stopDuration: 2.5 },
      { driverNumber: 12, lapNumber: 11, date: null, laneDuration: 22.2, stopDuration: 2.6 },
      { driverNumber: 1, lapNumber: 25, date: null, laneDuration: 22.1, stopDuration: 2.4 },
      // SC stop (should be excluded)
      { driverNumber: 12, lapNumber: 20, date: null, laneDuration: 35.0, stopDuration: 2.5 },
    ];
    const laps: SessionBundle["laps"] = [];
    for (const [dn, pitLap] of [[1, 10], [12, 11], [1, 25]] as const) {
      for (let ln = pitLap - 2; ln <= pitLap + 3; ln++) {
        const isIn = ln === pitLap;
        const isOut = ln === pitLap + 1;
        laps.push({
          driverNumber: dn,
          lapNumber: ln,
          dateStart: null,
          lapDuration: isIn ? 102.0 : isOut ? 100.0 : 90.0, // net loss = 22.0s
          durationSector1: null,
          durationSector2: null,
          durationSector3: null,
          isPitOutLap: isOut,
          i1Speed: null,
          i2Speed: null,
          stSpeed: null,
        });
      }
    }
    const bundle = makeBundle({
      session: { ...makeBundle().session, sessionType: "Race", sessionName: "Race" },
      pits,
      laps,
      raceControl: [{ date: null, lapNumber: 20, driverNumber: null, category: "SafetyCar", flag: null, scope: null, sector: null, qualifyingPhase: null, message: "SAFETY CAR DEPLOYED" }],
    });
    const est = estimateCircuitPitLoss(bundle, { isSameSeasonFallback: false });
    expect(est.method).toBe("net_race_loss");
    expect(est.usedGreenFlagOnly).toBe(true);
    expect(est.estimatedPitLossSec).toBeCloseTo(22.0, 4);
    expect(est.label).toBe("2026 reference");

    const estFallback = estimateCircuitPitLoss(bundle, { isSameSeasonFallback: true });
    expect(estFallback.label).toBe("2026 race (same-season test)");
  });
});

describe("engine/strategy", () => {
  test("chooses 1-stop when pit loss is high and deg is low, 2-stop when deg is high", () => {
    const lowDeg = estimatePreRaceStrategy({
      raceLaps: 50,
      pitLossSec: 25,
      compounds: {
        MEDIUM: { basePaceSec: 90.0, degSecPerLap: 0.03, stintCount: 4 },
        HARD: { basePaceSec: 90.3, degSecPerLap: 0.015, stintCount: 3 },
      },
    });
    expect(lowDeg.available).toBe(true);
    expect(lowDeg.label).toBe("Estimate (indicative)");
    expect(lowDeg.bestOverall?.stops).toBe(1);
    expect(lowDeg.synthesizedCompounds).toEqual(["SOFT"]);

    const highDeg = estimatePreRaceStrategy({
      raceLaps: 50,
      pitLossSec: 18,
      compounds: {
        SOFT: { basePaceSec: 89.2, degSecPerLap: 0.16, stintCount: 3 },
        MEDIUM: { basePaceSec: 89.8, degSecPerLap: 0.12, stintCount: 3 },
        HARD: { basePaceSec: 90.5, degSecPerLap: 0.09, stintCount: 3 },
      },
    });
    expect(highDeg.available).toBe(true);
    expect(highDeg.bestOverall?.stops).toBe(2);
    expect(highDeg.bestTwoStop!.optimalPitLaps.length).toBe(2);
    expect(highDeg.bestTwoStop!.pitWindows[0]!.minLap).toBeLessThanOrEqual(
      highDeg.bestTwoStop!.pitWindows[0]!.optimalLap,
    );
  });

  test("returns unavailable cleanly when no dry compound data or pit loss exists", () => {
    expect(estimatePreRaceStrategy({ raceLaps: 50, pitLossSec: 22, compounds: {} }).available).toBe(false);
    expect(
      estimatePreRaceStrategy({
        raceLaps: 50,
        pitLossSec: 0,
        compounds: { MEDIUM: { basePaceSec: 90, degSecPerLap: 0.05, stintCount: 2 } },
      }).available,
    ).toBe(false);
  });
});
