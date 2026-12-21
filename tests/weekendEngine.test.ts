import { describe, expect, test } from "bun:test";
import { analyzeDegradation, linearRegression, theilSenRegression } from "../engine/degradation";
import { cleanSessionLaps, extractNeutralizedLaps, median, parseIsoUtcMs } from "../engine/laps";
import { analyzeLongRuns, collectLongRunStints, fuelCorrectionPerLap } from "../engine/longRun";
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

  test("cleanSessionLaps drops slow cool-down laps even when they outnumber push laps in a stint", () => {
    const bundle = makeBundle({
      stints: [
        { driverNumber: 1, stintNumber: 1, compound: "SOFT", lapStart: 1, lapEnd: 8, tyreAgeAtStart: 0 },
      ],
      laps: [
        { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: 100.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: true, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 2, dateStart: null, lapDuration: 90.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 3, dateStart: null, lapDuration: 128.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 4, dateStart: null, lapDuration: 130.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 5, dateStart: null, lapDuration: 90.2, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 6, dateStart: null, lapDuration: 132.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 7, dateStart: null, lapDuration: 135.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
      ],
    });
    const cleaned = cleanSessionLaps(bundle);
    expect(cleaned.laps.map((l) => l.lapNumber)).toEqual([2, 5]);
    expect(cleaned.dropped.outlier).toBe(4);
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

  test("theilSenRegression is exact on linear data and resists a single massive outlier", () => {
    const clean = theilSenRegression([0, 1, 2, 3, 4], [90.0, 90.1, 90.2, 90.3, 90.4]);
    expect(clean).not.toBeNull();
    expect(clean!.slope).toBeCloseTo(0.1, 6);
    expect(clean!.intercept).toBeCloseTo(90.0, 6);
    expect(clean!.r2).toBeCloseTo(1.0, 6);

    const xs = [0, 1, 2, 3, 4, 5];
    const ys = [90.0, 90.1, 90.2, 90.3, 90.4, 98.0];
    const ols = linearRegression(xs, ys)!;
    const ts = theilSenRegression(xs, ys)!;
    expect(Math.abs(ts.slope - 0.1)).toBeLessThan(Math.abs(ols.slope - 0.1));
    expect(ts.slope).toBeCloseTo(0.1, 3);
    expect(ts.intercept).toBeCloseTo(90.0, 2);
  });

  test("collectLongRunStints rejects alternating push-cool-push stints and applies tiered stint length", () => {
    // Alternating push (87.5) and cool-down (115.0) laps -> remaining clean laps are [2, 4, 6, 8, 10] (density 5/9 < 0.78)
    const pushCoolLaps = Array.from({ length: 11 }, (_, i) => ({
      driverNumber: 1,
      lapNumber: i + 1,
      dateStart: null,
      lapDuration: i === 0 ? 95.0 : i % 2 === 1 ? 87.5 : 115.0,
      durationSector1: null,
      durationSector2: null,
      durationSector3: null,
      isPitOutLap: i === 0,
      i1Speed: null,
      i2Speed: null,
      stSpeed: null,
    }));
    const pushCoolBundle = makeBundle({
      stints: [{ driverNumber: 1, stintNumber: 1, compound: "HARD", lapStart: 1, lapEnd: 11, tyreAgeAtStart: 0 }],
      laps: pushCoolLaps,
    });
    const resPushCool = collectLongRunStints([pushCoolBundle]);
    expect(resPushCool.stints.length).toBe(0);

    // Tiered selection: when >= 2 contiguous runs of >= 7 laps exist on HARD, drop a 5-lap low-fuel run on HARD.
    const makeContiguousStint = (
      driverNumber: number,
      stintNumber: number,
      startLap: number,
      cleanCount: number,
      baseSec: number,
      slope: number,
    ) =>
      Array.from({ length: cleanCount + 1 }, (_, i) => ({
        driverNumber,
        lapNumber: startLap + i,
        dateStart: null,
        lapDuration: i === 0 ? baseSec + 8 : baseSec + slope * (i - 1),
        durationSector1: null,
        durationSector2: null,
        durationSector3: null,
        isPitOutLap: i === 0,
        i1Speed: null,
        i2Speed: null,
        stSpeed: null,
      }));

    const tieredBundle = makeBundle({
      stints: [
        { driverNumber: 1, stintNumber: 1, compound: "HARD", lapStart: 1, lapEnd: 7, tyreAgeAtStart: 0 }, // 5 clean laps (L2-L6, L7 pit-in)
        { driverNumber: 1, stintNumber: 2, compound: "HARD", lapStart: 8, lapEnd: 16, tyreAgeAtStart: 0 }, // 8 clean laps (L9-L16)
        { driverNumber: 12, stintNumber: 1, compound: "HARD", lapStart: 1, lapEnd: 9, tyreAgeAtStart: 0 }, // 8 clean laps (L2-L9)
      ],
      laps: [
        ...makeContiguousStint(1, 1, 1, 6, 89.5, 0.01),
        ...makeContiguousStint(1, 2, 8, 8, 94.0, 0.04),
        ...makeContiguousStint(12, 1, 1, 8, 94.2, 0.04),
      ],
    });
    const tiered = collectLongRunStints([tieredBundle]);
    expect(tiered.stints.length).toBe(2);
    expect(tiered.stints.every((s) => s.lapCount >= 7)).toBe(true);
  });

  test("analyzeDegradation corrects team selection bias so SOFT < MEDIUM < HARD", () => {
    const makeRun = (
      driverNumber: number,
      startLap: number,
      cleanCount: number,
      baseSec: number,
      slope: number,
    ) =>
      Array.from({ length: cleanCount + 1 }, (_, i) => ({
        driverNumber,
        lapNumber: startLap + i,
        dateStart: null,
        lapDuration: i === 0 ? baseSec + 6 : baseSec + slope * (i - 1),
        durationSector1: null,
        durationSector2: null,
        durationSector3: null,
        isPitOutLap: i === 0,
        i1Speed: null,
        i2Speed: null,
        stSpeed: null,
      }));

    const bundle = makeBundle({
      drivers: [
        { driverNumber: 1, driverAbbr: "VER", fullName: "Max Verstappen", teamName: "Red Bull", teamColour: null, countryCode: "NED" },
        { driverNumber: 12, driverAbbr: "ANT", fullName: "Kimi Antonelli", teamName: "Mercedes", teamColour: null, countryCode: "ITA" },
        { driverNumber: 77, driverAbbr: "BOT", fullName: "Valtteri Bottas", teamName: "Cadillac", teamColour: null, countryCode: "FIN" },
      ],
      stints: [
        // Low-fuel single laps establish each car's speed benchmark (Red Bull 89.0, Mercedes 90.2, Cadillac 91.5)
        { driverNumber: 1, stintNumber: 1, compound: "SOFT", lapStart: 1, lapEnd: 3, tyreAgeAtStart: 0 },
        { driverNumber: 1, stintNumber: 2, compound: "HARD", lapStart: 4, lapEnd: 12, tyreAgeAtStart: 0 },
        { driverNumber: 12, stintNumber: 1, compound: "SOFT", lapStart: 1, lapEnd: 3, tyreAgeAtStart: 0 },
        { driverNumber: 12, stintNumber: 2, compound: "SOFT", lapStart: 4, lapEnd: 13, tyreAgeAtStart: 0 },
        { driverNumber: 12, stintNumber: 3, compound: "MEDIUM", lapStart: 14, lapEnd: 22, tyreAgeAtStart: 0 },
        { driverNumber: 77, stintNumber: 1, compound: "SOFT", lapStart: 1, lapEnd: 3, tyreAgeAtStart: 0 },
        { driverNumber: 77, stintNumber: 2, compound: "MEDIUM", lapStart: 4, lapEnd: 12, tyreAgeAtStart: 0 },
      ],
      laps: [
        // Quali-sim benchmark laps (L1 out, L2 timed, L3 pit-in)
        { driverNumber: 1, lapNumber: 1, dateStart: null, lapDuration: 96, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: true, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 2, dateStart: null, lapDuration: 89.0, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 1, lapNumber: 3, dateStart: null, lapDuration: 99, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 12, lapNumber: 1, dateStart: null, lapDuration: 97, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: true, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 12, lapNumber: 2, dateStart: null, lapDuration: 90.2, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 12, lapNumber: 3, dateStart: null, lapDuration: 100, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 77, lapNumber: 1, dateStart: null, lapDuration: 98, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: true, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 77, lapNumber: 2, dateStart: null, lapDuration: 91.5, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        { driverNumber: 77, lapNumber: 3, dateStart: null, lapDuration: 101, durationSector1: null, durationSector2: null, durationSector3: null, isPitOutLap: false, i1Speed: null, i2Speed: null, stSpeed: null },
        // Long runs: Fast Red Bull runs HARD (93.2); Midfield Mercedes runs SOFT (93.5) and MEDIUM (94.0); Slow Cadillac runs MEDIUM (95.3)
        ...makeRun(1, 4, 8, 93.2, 0.02),
        ...makeRun(12, 4, 9, 93.5, 0.06),
        ...makeRun(12, 14, 8, 94.0, 0.04),
        ...makeRun(77, 4, 8, 95.3, 0.04),
      ],
    });

    const deg = analyzeDegradation([bundle], { fuel: { raceLaps: 57 } });
    const byComp = new Map(deg.byCompound.map((c) => [c.compound, c]));
    expect(byComp.get("SOFT")!.basePaceSec).toBeLessThan(byComp.get("MEDIUM")!.basePaceSec);
    expect(byComp.get("MEDIUM")!.basePaceSec).toBeLessThan(byComp.get("HARD")!.basePaceSec);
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

  test("damps post-thermal degradation on long stints and notes small-sample shrinkage", () => {
    // Moderate FP thermal slopes (~0.10 s/lap) with normal pit loss (24s) should prefer 1-stop once post-thermal wear damps
    const moderateThermal = estimatePreRaceStrategy({
      raceLaps: 58,
      pitLossSec: 24,
      compounds: {
        SOFT: { basePaceSec: 89.6, degSecPerLap: 0.12, stintCount: 2 },
        MEDIUM: { basePaceSec: 90.0, degSecPerLap: 0.09, stintCount: 6 },
        HARD: { basePaceSec: 90.4, degSecPerLap: 0.065, stintCount: 4 },
      },
    });
    expect(moderateThermal.available).toBe(true);
    expect(moderateThermal.bestOverall?.stops).toBe(1);
    expect(moderateThermal.assumptions.some((a) => a.includes("thermal horizon"))).toBe(true);
    expect(moderateThermal.assumptions.some((a) => a.includes("Small-sample"))).toBe(true);
  });
});
