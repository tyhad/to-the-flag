/**
 * 2026 fuel-correction calibration & strategy backtest against real OpenF1 sessions DB.
 * Usage: bun run scripts/strategyBacktest.ts [path-to-f1gstats-sessions.sqlite]
 */
import { config } from "../config";
import { loadRoundPracticeBundles, loadSessionBundle, loadSessionsIndex } from "../data/loadSessions";
import { analyzeDegradation } from "../engine/degradation";
import { extractNeutralizedLaps, isDryCompound, median } from "../engine/laps";
import { estimateCircuitPitLoss } from "../engine/pitLoss";
import { estimatePreRaceStrategy, type CompoundModelInput } from "../engine/strategy";
import type { DryCompound } from "../engine/weekendTypes";

const dbPath = process.argv[2] ?? config.f1gstatsSessionsDb;
const index = loadSessionsIndex(dbPath, 2026);
const races = index.sessions.filter((s) => s.sessionType === "Race" && s.isFinal);

console.log(`=== 2026 Fuel Calibration & Strategy Backtest ===`);
console.log(`DB: ${dbPath} (${races.length} final Race sessions)\n`);

const candidates = [0.0, 0.02, 0.03, 0.035, 0.04, 0.05, 0.06];

// Collect actual race dry stint slopes (green flag, >= 8 laps) and modal top-10 strategy per round.
interface RoundActual {
  round: number;
  raceName: string;
  raceLaps: number;
  pitLossSec: number | null;
  pitLossMethod: string;
  isWet: boolean;
  raceDegByCompound: Map<DryCompound, number>;
  modalStops: number | null;
  medianFirstPitLap: number | null;
}

const actuals: RoundActual[] = [];
const roundPractice = new Map<number, ReturnType<typeof loadRoundPracticeBundles>>();

for (const raceMeta of races) {
  const raceBundle = loadSessionBundle(dbPath, raceMeta.sessionKey);
  if (!raceBundle) continue;
  const practiceBundles = loadRoundPracticeBundles(dbPath, 2026, raceMeta.round);
  roundPractice.set(raceMeta.round, practiceBundles);

  const wetCount = raceBundle.stints.filter(
    (s) => s.compound === "INTERMEDIATE" || s.compound === "WET",
  ).length;
  const isWet = wetCount >= 4;

  const pitLoss = estimateCircuitPitLoss(raceBundle, { isSameSeasonFallback: true });
  const raceDeg = analyzeDegradation([raceBundle], {
    minStintLaps: 8,
    fuel: { fuelEffectSecPerKg: 0.035, raceFuelKg: 70, raceLaps: pitLoss.raceLaps || 57 },
  });
  const raceDegByCompound = new Map<DryCompound, number>();
  for (const row of raceDeg.byCompound) {
    raceDegByCompound.set(row.compound, row.correctedSlopeSecPerLap);
  }

  // Modal stop count and median first pit lap among top-10 finishers (excluding neutralized laps).
  const neutralized = extractNeutralizedLaps(raceBundle.raceControl);
  const top10 = new Set(
    raceBundle.results
      .filter((r) => r.position !== null && r.position >= 1 && r.position <= 10 && !r.dnf)
      .map((r) => r.driverNumber),
  );
  const stopCounts: number[] = [];
  const firstPitLaps: number[] = [];
  for (const dn of top10) {
    const drvPits = raceBundle.pits
      .filter((p) => p.driverNumber === dn && (p.laneDuration ?? 0) >= 12 && (p.laneDuration ?? 0) <= 60)
      .sort((a, b) => a.lapNumber - b.lapNumber);
    stopCounts.push(drvPits.length);
    if (drvPits.length > 0 && !neutralized.has(drvPits[0]!.lapNumber)) {
      firstPitLaps.push(drvPits[0]!.lapNumber);
    }
  }
  const freq = new Map<number, number>();
  for (const sc of stopCounts) freq.set(sc, (freq.get(sc) ?? 0) + 1);
  let modalStops: number | null = null;
  let bestFreq = 0;
  for (const [sc, cnt] of freq) {
    if (cnt > bestFreq) {
      bestFreq = cnt;
      modalStops = sc;
    }
  }

  actuals.push({
    round: raceMeta.round,
    raceName: raceMeta.raceName,
    raceLaps: pitLoss.raceLaps,
    pitLossSec: pitLoss.estimatedPitLossSec,
    pitLossMethod: pitLoss.method,
    isWet,
    raceDegByCompound,
    modalStops,
    medianFirstPitLap: median(firstPitLaps),
  });
}

console.log("--- 1. Pit-loss estimates (2026 races) ---");
console.log("Rnd Race                         Laps PitLoss Method         Wet  ActualStops 1stPit");
for (const a of actuals) {
  console.log(
    `${String(a.round).padStart(2)}  ${a.raceName.padEnd(28)} ${String(a.raceLaps).padStart(4)} ${(a.pitLossSec !== null ? a.pitLossSec.toFixed(2) + "s" : "n/a").padStart(7)} ${a.pitLossMethod.padEnd(14)} ${a.isWet ? "YES" : "no "}  ${String(a.modalStops ?? "-").padStart(11)} ${String(a.medianFirstPitLap !== null ? a.medianFirstPitLap.toFixed(1) : "-").padStart(6)}`,
  );
}

console.log("\n--- 2. Fuel correction calibration (FP vs Race dry-stint slope, same compound & round) ---");
console.log("  s/kg  nPairs   Bias(s/lap)   MAE(s/lap)  MedErr(s/lap)");
for (const k of candidates) {
  const errs: number[] = [];
  for (const a of actuals) {
    if (a.isWet || a.raceLaps < 10) continue;
    const fpBundles = roundPractice.get(a.round) ?? [];
    if (fpBundles.length === 0) continue;
    const fpDeg = analyzeDegradation(fpBundles, {
      minStintLaps: 5,
      fuel: { fuelEffectSecPerKg: k, raceFuelKg: 70, raceLaps: a.raceLaps },
    });
    const raceDeg = analyzeDegradation([loadSessionBundle(dbPath, races.find((r) => r.round === a.round)!.sessionKey)!], {
      minStintLaps: 8,
      fuel: { fuelEffectSecPerKg: k, raceFuelKg: 70, raceLaps: a.raceLaps },
    });
    const raceMap = new Map(raceDeg.byCompound.map((r) => [r.compound, r.correctedSlopeSecPerLap]));
    for (const row of fpDeg.byCompound) {
      if (!isDryCompound(row.compound)) continue;
      const actualSlope = raceMap.get(row.compound);
      if (actualSlope === undefined) continue;
      // Compare raw FP slope + fuel_per_lap vs raw Race slope + fuel_per_lap
      errs.push(row.correctedSlopeSecPerLap - actualSlope);
    }
  }
  const bias = errs.length ? errs.reduce((s, e) => s + e, 0) / errs.length : NaN;
  const mae = errs.length ? errs.reduce((s, e) => s + Math.abs(e), 0) / errs.length : NaN;
  const medErr = median(errs.map(Math.abs)) ?? NaN;
  console.log(
    `  ${k.toFixed(3).padStart(5)}  ${String(errs.length).padStart(6)}  ${bias.toFixed(4).padStart(12)}  ${mae.toFixed(4).padStart(11)}  ${medErr.toFixed(4).padStart(13)}`,
  );
}

// Note: also check raw FP slope vs fuel-corrected Race slope (since FP has ~constant low fuel vs burning race fuel).
console.log("\n--- 2b. Constant-fuel FP vs fuel-corrected Race slope ---");
console.log("  s/kg  nPairs   Bias(s/lap)   MAE(s/lap)  MedErr(s/lap)");
for (const k of candidates) {
  const errs: number[] = [];
  for (const a of actuals) {
    if (a.isWet || a.raceLaps < 10) continue;
    const fpBundles = roundPractice.get(a.round) ?? [];
    if (fpBundles.length === 0) continue;
    const fpDeg = analyzeDegradation(fpBundles, {
      minStintLaps: 5,
      fuel: { fuelEffectSecPerKg: k, raceFuelKg: 70, raceLaps: a.raceLaps },
    });
    const raceBundle = loadSessionBundle(dbPath, races.find((r) => r.round === a.round)!.sessionKey)!;
    const raceDeg = analyzeDegradation([raceBundle], {
      minStintLaps: 8,
      fuel: { fuelEffectSecPerKg: k, raceFuelKg: 70, raceLaps: a.raceLaps },
    });
    const raceMap = new Map(raceDeg.byCompound.map((r) => [r.compound, r.correctedSlopeSecPerLap]));
    for (const row of fpDeg.byCompound) {
      const actualSlope = raceMap.get(row.compound);
      if (actualSlope === undefined) continue;
      // FP uses ~0 fuel burn over short stint vs race fuel burn
      errs.push(row.rawSlopeSecPerLap - actualSlope);
    }
  }
  const bias = errs.length ? errs.reduce((s, e) => s + e, 0) / errs.length : NaN;
  const mae = errs.length ? errs.reduce((s, e) => s + Math.abs(e), 0) / errs.length : NaN;
  const medErr = median(errs.map(Math.abs)) ?? NaN;
  console.log(
    `  ${k.toFixed(3).padStart(5)}  ${String(errs.length).padStart(6)}  ${bias.toFixed(4).padStart(12)}  ${mae.toFixed(4).padStart(11)}  ${medErr.toFixed(4).padStart(13)}`,
  );
}

console.log("\n--- 3. Pre-race Strategy Backtest (dry 2026 races, using default 0.035 s/kg) ---");
let dryTested = 0;
let stopMatches = 0;
const pitLapErrs: number[] = [];
for (const a of actuals) {
  if (a.isWet || !a.pitLossSec || a.raceLaps < 20 || a.modalStops === null) continue;
  const fpBundles = roundPractice.get(a.round) ?? [];
  if (fpBundles.length === 0) continue;
  const deg = analyzeDegradation(fpBundles, {
    minStintLaps: 5,
    fuel: { fuelEffectSecPerKg: 0.035, raceFuelKg: 70, raceLaps: a.raceLaps },
  });
  const compounds: Partial<Record<DryCompound, CompoundModelInput>> = {};
  for (const r of deg.byCompound) {
    compounds[r.compound] = {
      basePaceSec: r.basePaceSec,
      degSecPerLap: r.correctedSlopeSecPerLap,
      stintCount: r.stintCount,
    };
  }
  const strat = estimatePreRaceStrategy({
    raceLaps: a.raceLaps,
    pitLossSec: a.pitLossSec,
    compounds,
  });
  if (!strat.available || !strat.bestOverall) continue;
  dryTested++;
  const predStops = strat.bestOverall.stops;
  const match = predStops === a.modalStops;
  if (match) stopMatches++;
  const predPit1 = strat.bestOverall.optimalPitLaps[0]!;
  const err = a.medianFirstPitLap !== null ? predPit1 - a.medianFirstPitLap : null;
  if (err !== null) pitLapErrs.push(Math.abs(err));
  console.log(
    `  R${String(a.round).padStart(2)} ${a.raceName.padEnd(26)} pred=${predStops} (${strat.bestOverall.compounds.map((c) => c[0]).join("-")}) p1=${String(predPit1).padStart(2)} | actual=${a.modalStops} p1=${String(a.medianFirstPitLap?.toFixed(1) ?? "-").padStart(4)} | ${match ? "HIT " : "MISS"}`,
  );
}
console.log(
  `\nSummary: stop-count accuracy = ${stopMatches}/${dryTested} (${dryTested ? ((stopMatches / dryTested) * 100).toFixed(1) : "0"}%), median |first-pit error| = ${pitLapErrs.length ? median(pitLapErrs)!.toFixed(1) : "n/a"} laps`,
);
