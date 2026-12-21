/**
 * Pure circuit pit-loss estimation from a reference Race session.
 */
import { extractNeutralizedLaps, median } from "./laps";
import type { SessionBundle } from "./weekendTypes";

export interface PitLossEstimate {
  referenceSessionKey: number;
  referenceSeason: number;
  referenceRound: number;
  circuitId: string | null;
  raceLaps: number;
  estimatedPitLossSec: number | null;
  medianLaneDurationSec: number | null;
  medianStopDurationSec: number | null;
  netLossSampleCount: number;
  laneSampleCount: number;
  usedGreenFlagOnly: boolean;
  method: "net_race_loss" | "lane_duration" | "none";
  label: string;
}

const MIN_NORMAL_LANE_SEC = 12;
const MAX_NORMAL_LANE_SEC = 45;
const MIN_NET_LOSS_SEC = 12;
const MAX_NET_LOSS_SEC = 38;
const MIN_STOP_SEC = 1.5;
const MAX_STOP_SEC = 10;

export function estimateCircuitPitLoss(
  raceBundle: SessionBundle,
  options?: { isSameSeasonFallback?: boolean },
): PitLossEstimate {
  const isSameSeasonFallback = options?.isSameSeasonFallback ?? false;
  const season = raceBundle.session.season;
  const label = isSameSeasonFallback
    ? `${season} race (same-season test)`
    : `${season} reference`;

  const neutralized = extractNeutralizedLaps(raceBundle.raceControl);

  const maxLapFromLaps = raceBundle.laps.reduce(
    (max, l) => (l.lapNumber > max ? l.lapNumber : max),
    0,
  );
  const maxLapFromResults = raceBundle.results.reduce(
    (max, r) => ((r.numberOfLaps ?? 0) > max ? (r.numberOfLaps ?? 0) : max),
    0,
  );
  const raceLaps = Math.max(maxLapFromLaps, maxLapFromResults);

  const normalPits = raceBundle.pits.filter(
    (p) =>
      p.laneDuration !== null &&
      p.laneDuration >= MIN_NORMAL_LANE_SEC &&
      p.laneDuration <= MAX_NORMAL_LANE_SEC,
  );

  const greenPits = normalPits.filter(
    (p) => !neutralized.has(p.lapNumber) && !neutralized.has(p.lapNumber + 1),
  );
  const usedGreenFlagOnly = greenPits.length >= 3;
  const selectedPits = usedGreenFlagOnly ? greenPits : normalPits;

  const laneDurations = selectedPits
    .map((p) => p.laneDuration)
    .filter((v): v is number => v !== null);
  const stopDurations = selectedPits
    .map((p) => p.stopDuration)
    .filter((v): v is number => v !== null && v >= MIN_STOP_SEC && v <= MAX_STOP_SEC);

  const medianLaneDurationSec = median(laneDurations);
  const medianStopDurationSec = median(stopDurations);

  // Build driver -> lapNumber -> lapDuration map for net race-time pit loss.
  const lapTimeByDrv = new Map<number, Map<number, number>>();
  for (const lap of raceBundle.laps) {
    if (lap.lapDuration === null || lap.lapDuration <= 0) continue;
    let map = lapTimeByDrv.get(lap.driverNumber);
    if (!map) {
      map = new Map();
      lapTimeByDrv.set(lap.driverNumber, map);
    }
    map.set(lap.lapNumber, lap.lapDuration);
  }

  const netLosses: number[] = [];
  for (const pit of selectedPits) {
    const drvMap = lapTimeByDrv.get(pit.driverNumber);
    if (!drvMap) continue;
    const inLap = drvMap.get(pit.lapNumber);
    const outLap = drvMap.get(pit.lapNumber + 1);
    if (inLap === undefined || outLap === undefined) continue;

    const adjacent: number[] = [];
    for (const offset of [-2, -1, 2, 3]) {
      const ln = pit.lapNumber + offset;
      if (ln < 2 || neutralized.has(ln)) continue;
      const t = drvMap.get(ln);
      if (t !== undefined) adjacent.push(t);
    }
    const baseLap = median(adjacent);
    if (baseLap === null) continue;

    const netLoss = inLap + outLap - 2 * baseLap;
    if (netLoss >= MIN_NET_LOSS_SEC && netLoss <= MAX_NET_LOSS_SEC) {
      netLosses.push(netLoss);
    }
  }

  const medianNetLoss = netLosses.length >= 3 ? median(netLosses) : null;
  let estimatedPitLossSec: number | null = null;
  let method: PitLossEstimate["method"] = "none";

  if (medianNetLoss !== null) {
    estimatedPitLossSec = medianNetLoss;
    method = "net_race_loss";
  } else if (medianLaneDurationSec !== null) {
    estimatedPitLossSec = medianLaneDurationSec;
    method = "lane_duration";
  }

  return {
    referenceSessionKey: raceBundle.session.sessionKey,
    referenceSeason: season,
    referenceRound: raceBundle.session.round,
    circuitId: raceBundle.session.circuitId,
    raceLaps,
    estimatedPitLossSec,
    medianLaneDurationSec,
    medianStopDurationSec,
    netLossSampleCount: netLosses.length,
    laneSampleCount: laneDurations.length,
    usedGreenFlagOnly,
    method,
    label,
  };
}
