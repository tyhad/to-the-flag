/**
 * 2026 compound pace audit, degradation comparison & strategy backtest against real OpenF1 sessions DB.
 * Usage: bun run scripts/strategyBacktest.ts [path-to-f1gstats-sessions.sqlite]
 */
import { config } from "../config";
import { loadRoundPracticeBundles, loadSessionBundle, loadSessionsIndex } from "../data/loadSessions";
import { analyzeDegradation } from "../engine/degradation";
import { extractNeutralizedLaps, isDryCompound, mean, median } from "../engine/laps";
import { estimateCircuitPitLoss } from "../engine/pitLoss";
import { estimatePreRaceStrategy, type CompoundModelInput } from "../engine/strategy";
import type { DryCompound } from "../engine/weekendTypes";

const dbPath = process.argv[2] ?? config.f1gstatsSessionsDb;
const index = loadSessionsIndex(dbPath, 2026);
const races = index.sessions.filter((s) => s.sessionType === "Race" && s.isFinal);

console.log(`=== 2026 Compound Pace Audit, Degradation & Strategy Backtest ===`);
console.log(`DB: ${dbPath} (${races.length} final Race sessions)\n`);

const candidates = [0.0, 0.02, 0.03, 0.035, 0.04, 0.05, 0.06];

interface RoundActual {
  round: number;
  raceName: string;
  raceLaps: number;
  pitLossSec: number | null;
  pitLossMethod: string;
  isWet: boolean;
  raceSessionKey: number;
  modalStops: number | null;
  medianFirstPitLap: number | null;
}

const actuals: RoundActual[] = [];
const roundPractice = new Map<number, ReturnType<typeof loadRoundPracticeBundles>>();
const raceBundleCache = new Map<number, NonNullable<ReturnType<typeof loadSessionBundle>>>();

for (const raceMeta of races) {
  const raceBundle = loadSessionBundle(dbPath, raceMeta.sessionKey);
  if (!raceBundle) continue;
  raceBundleCache.set(raceMeta.round, raceBundle);
  const practiceBundles = loadRoundPracticeBundles(dbPath, 2026, raceMeta.round);
  roundPractice.set(raceMeta.round, practiceBundles);

  const wetCount = raceBundle.stints.filter(
    (s) => s.compound === "INTERMEDIATE" || s.compound === "WET",
  ).length;
  const isWet = wetCount >= 4;

  const pitLoss = estimateCircuitPitLoss(raceBundle, { isSameSeasonFallback: true });

  // Unchanged benchmark definition: modal stop count (12 <= laneDuration <= 60s) and median green-flag 1st pit among top-10 finishers.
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
    raceSessionKey: raceMeta.sessionKey,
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

console.log("\n--- 2. Compound pace ordering audit (all 23 rounds & 20 dry rounds) ---");
let hsAll = 0;
let nhsAll = 0;
let hmAll = 0;
let nhmAll = 0;
let hsDry = 0;
let nhsDry = 0;
let hmDry = 0;
let nhmDry = 0;
let msDry = 0;
let nmsDry = 0;

for (const a of actuals) {
  const fpBundles = roundPractice.get(a.round) ?? [];
  if (fpBundles.length === 0) continue;
  const deg = analyzeDegradation(fpBundles, {
    fuel: { fuelEffectSecPerKg: 0.035, raceFuelKg: 70, raceLaps: a.raceLaps || 57 },
  });
  const byComp = new Map(deg.byCompound.map((c) => [c.compound, c]));
  const s = byComp.get("SOFT");
  const m = byComp.get("MEDIUM");
  const h = byComp.get("HARD");

  if (h && s) {
    nhsAll++;
    if (h.basePaceSec < s.basePaceSec) hsAll++;
    if (!a.isWet) {
      nhsDry++;
      if (h.basePaceSec < s.basePaceSec) hsDry++;
    }
  }
  if (h && m) {
    nhmAll++;
    if (h.basePaceSec < m.basePaceSec) hmAll++;
    if (!a.isWet) {
      nhmDry++;
      if (h.basePaceSec < m.basePaceSec) hmDry++;
    }
  }
  if (!a.isWet && m && s) {
    nmsDry++;
    if (m.basePaceSec < s.basePaceSec) msDry++;
  }
}

console.log(`All 23 rounds: HARD < SOFT = ${hsAll}/${nhsAll}, HARD < MEDIUM = ${hmAll}/${nhmAll}`);
console.log(
  `Dry 20 rounds: HARD < SOFT = ${hsDry}/${nhsDry}, HARD < MEDIUM = ${hmDry}/${nhmDry}, MEDIUM < SOFT = ${msDry}/${nmsDry}`,
);

// Concrete R23 Abu Dhabi FP2 diagnostic check (previous STRATEGY.md §8 anomaly example)
const r23Fp2 = (roundPractice.get(23) ?? []).find((b) => b.session.sessionType === "FP2");
if (r23Fp2) {
  const r23Deg = analyzeDegradation([r23Fp2], {
    fuel: { fuelEffectSecPerKg: 0.035, raceFuelKg: 70, raceLaps: 58 },
  });
  const parts = r23Deg.byCompound.map(
    (c) => `${c.compound}(n=${c.stintCount}): base=${c.basePaceSec.toFixed(3)}s slope=${c.correctedSlopeSecPerLap.toFixed(3)}`,
  );
  console.log(`R23 Abu Dhabi FP2 check: ${parts.join(" | ")}`);
}

console.log("\n--- 3. FP vs Race clean dry-stint degradation comparison (20 dry rounds) ---");
console.log("Note: fuelEffectSecPerKg = 0.035 s/kg/lap is a vehicle mass-sensitivity constant.");
console.log("  s/kg  nPairs  FPcorr-RCcorr: Bias      MAE   Med|Err|  |  FPraw-RCcorr: Bias      MAE   Med|Err|");
for (const k of candidates) {
  const corrErrs: number[] = [];
  const rawVsCorrErrs: number[] = [];
  for (const a of actuals) {
    if (a.isWet || a.raceLaps < 10) continue;
    const fpBundles = roundPractice.get(a.round) ?? [];
    const raceBundle = raceBundleCache.get(a.round);
    if (fpBundles.length === 0 || !raceBundle) continue;
    const fpDeg = analyzeDegradation(fpBundles, {
      fuel: { fuelEffectSecPerKg: k, raceFuelKg: 70, raceLaps: a.raceLaps },
    });
    const raceDeg = analyzeDegradation([raceBundle], {
      minStintLaps: 8,
      fuel: { fuelEffectSecPerKg: k, raceFuelKg: 70, raceLaps: a.raceLaps },
      shrinkPriorStints: 0,
    });
    const raceMap = new Map(raceDeg.byCompound.map((r) => [r.compound, r.correctedSlopeSecPerLap]));
    for (const row of fpDeg.byCompound) {
      if (!isDryCompound(row.compound)) continue;
      const actualSlope = raceMap.get(row.compound);
      if (actualSlope === undefined) continue;
      corrErrs.push(row.correctedSlopeSecPerLap - actualSlope);
      rawVsCorrErrs.push(row.rawSlopeSecPerLap - actualSlope);
    }
  }
  const cBias = mean(corrErrs) ?? NaN;
  const cMae = mean(corrErrs.map(Math.abs)) ?? NaN;
  const cMed = median(corrErrs.map(Math.abs)) ?? NaN;
  const rBias = mean(rawVsCorrErrs) ?? NaN;
  const rMae = mean(rawVsCorrErrs.map(Math.abs)) ?? NaN;
  const rMed = median(rawVsCorrErrs.map(Math.abs)) ?? NaN;
  console.log(
    `  ${k.toFixed(3).padStart(5)}  ${String(corrErrs.length).padStart(6)}  ${(cBias >= 0 ? "+" : "") + cBias.toFixed(4).padStart(8)}  ${cMae.toFixed(4).padStart(8)}  ${cMed.toFixed(4).padStart(9)}  |  ${(rBias >= 0 ? "+" : "") + rBias.toFixed(4).padStart(8)}  ${rMae.toFixed(4).padStart(8)}  ${rMed.toFixed(4).padStart(9)}`,
  );
}

console.log("\n--- 4. Pre-race Strategy Backtest (dry 2026 races, default 0.035 s/kg, H=14, post-thermal 0.5x) ---");
let dryTested = 0;
let stopMatches = 0;
let regularMatches = 0;
let regularTotal = 0;
const pitLapErrs: number[] = [];

for (const a of actuals) {
  if (a.isWet || !a.pitLossSec || a.raceLaps < 20 || a.modalStops === null) continue;
  const fpBundles = roundPractice.get(a.round) ?? [];
  if (fpBundles.length === 0) continue;
  const deg = analyzeDegradation(fpBundles, {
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
  if (a.modalStops === 1 || a.modalStops === 2) {
    regularTotal++;
    if (match) regularMatches++;
  }
  const predPit1 = strat.bestOverall.optimalPitLaps[0]!;
  const err = a.medianFirstPitLap !== null ? predPit1 - a.medianFirstPitLap : null;
  if (err !== null) pitLapErrs.push(Math.abs(err));
  const cNote = (["SOFT", "MEDIUM", "HARD"] as const)
    .map((c) => {
      const u = strat.compoundsUsed[c];
      return `${c[0]}:${u.basePaceSec.toFixed(2)}(${u.degSecPerLap.toFixed(3)}${u.synthesized ? "*" : ""})`;
    })
    .join(" ");
  console.log(
    `  R${String(a.round).padStart(2)} ${a.raceName.padEnd(24)} | ${cNote} | pred=${predStops} (${strat.bestOverall.compounds.map((c) => c[0]).join("-")}) p1=${String(predPit1).padStart(2)} | actual=${a.modalStops} p1=${String(a.medianFirstPitLap?.toFixed(1) ?? "-").padStart(4)} | ${match ? "HIT " : "MISS"}`,
  );
}

console.log(
  `\nSummary: available=${dryTested}/20 dry rounds, stop-count accuracy = ${stopMatches}/${dryTested} (${dryTested ? ((stopMatches / dryTested) * 100).toFixed(1) : "0"}%) [${regularMatches}/${regularTotal} on 1/2-stop races], median |first-pit error| = ${pitLapErrs.length ? median(pitLapErrs)!.toFixed(1) : "n/a"} laps`,
);
console.log(
  `Notes on benchmark edge races: R13 Italian GP had modal 0 regular stops due to a Lap 3 Red Flag tyre change; R6 Monaco (modal 3) and R15 Azerbaijan (modal 2) included Safety Car pit-lane pass-throughs under the <=60s lane-duration rule.`,
);
