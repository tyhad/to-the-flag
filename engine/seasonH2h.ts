/**
 * Pure Season Head-to-Head engine (teammate battles & custom 2-driver comparisons).
 * No I/O, no DOM, no `new Date(`.
 */
import { mean, median } from "./laps";
import type { SeasonOverviewDataset, SeasonSessionResultInput } from "./weekendTypes";

export type H2hQualiPhase = "Q3" | "Q2" | "Q1" | "best" | null;
export type H2hDriverStatus = "FIN" | "DNF" | "DNS" | "DSQ" | null;

export interface H2hDriverSeasonStats {
  driverAbbr: string;
  fullName: string;
  teamName: string;
  teamsDriven: string[];
  roundsEntered: number;
  points: number;
  racePoints: number;
  sprintPoints: number;
  wins: number;
  podiums: number;
  poles: number;
  dnfs: number;
  dns: number;
  dsq: number;
  avgGrid: number | null;
  avgFinish: number | null;
  avgGridDelta: number | null;
  bestFinish: number | null;
  bestQuali: number | null;
}

export interface H2hRoundComparison {
  round: number;
  raceName: string;
  sameTeam: boolean;
  teamA: string | null;
  teamB: string | null;
  qualiPosA: number | null;
  qualiPosB: number | null;
  qualiGapSec: number | null;
  qualiGapPct: number | null;
  qualiPhase: H2hQualiPhase;
  sprintQualiPosA: number | null;
  sprintQualiPosB: number | null;
  gridA: number | null;
  gridB: number | null;
  racePosA: number | null;
  racePosB: number | null;
  raceStatusA: H2hDriverStatus;
  raceStatusB: H2hDriverStatus;
  sprintPosA: number | null;
  sprintPosB: number | null;
  sprintStatusA: H2hDriverStatus;
  sprintStatusB: H2hDriverStatus;
  pointsA: number;
  pointsB: number;
}

export interface DriverH2hComparison {
  driverA: H2hDriverSeasonStats;
  driverB: H2hDriverSeasonStats;
  sharedRounds: number;
  sameTeamRounds: number;
  qualifying: {
    winsA: number;
    winsB: number;
    ties: number;
    total: number;
    medianGapSec: number | null;
    meanGapSec: number | null;
    medianGapPct: number | null;
    meanGapPct: number | null;
    gapSamples: number;
  };
  sprintQualifying: {
    winsA: number;
    winsB: number;
    ties: number;
    total: number;
  };
  race: {
    winsA: number;
    winsB: number;
    bothDnf: number;
    total: number;
  };
  sprint: {
    winsA: number;
    winsB: number;
    bothDnf: number;
    total: number;
  };
  rounds: H2hRoundComparison[];
}

export interface TeammatePairSummary {
  teamName: string;
  driverA: string;
  driverB: string;
  fullNameA: string;
  fullNameB: string;
  sharedTeamRounds: number;
  isPrimaryForTeam: boolean;
  qualiWinsA: number;
  qualiWinsB: number;
  qualiMedianGapSec: number | null;
  qualiMedianGapPct: number | null;
  raceWinsA: number;
  raceWinsB: number;
  raceBothDnf: number;
  pointsA: number;
  pointsB: number;
}

export interface SeasonH2hCatalog {
  season: number;
  totalRounds: number;
  drivers: H2hDriverSeasonStats[];
  teammatePairs: TeammatePairSummary[];
}

export interface ComputeH2hOptions {
  sameTeamOnly?: boolean;
  teamFilter?: string;
}

function roundNum(val: number | null, digits = 3): number | null {
  if (val === null || !Number.isFinite(val)) return null;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function isPositiveSec(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

function resolveStatus(row: SeasonSessionResultInput | undefined): H2hDriverStatus {
  if (!row) return null;
  if (row.dns) return "DNS";
  if (row.dsq) return "DSQ";
  if (row.dnf) return "DNF";
  if (row.position !== null && row.position > 0) return "FIN";
  return "DNF";
}

function compareQualiPhaseTime(
  a: SeasonSessionResultInput | undefined,
  b: SeasonSessionResultInput | undefined,
): { gapSec: number | null; gapPct: number | null; phase: H2hQualiPhase } {
  if (!a || !b) return { gapSec: null, gapPct: null, phase: null };

  const checks: readonly { phase: Exclude<H2hQualiPhase, null>; tA: number | null; tB: number | null }[] = [
    { phase: "Q3", tA: a.q3Sec, tB: b.q3Sec },
    { phase: "Q2", tA: a.q2Sec, tB: b.q2Sec },
    { phase: "Q1", tA: a.q1Sec, tB: b.q1Sec },
    { phase: "best", tA: a.bestLapSec, tB: b.bestLapSec },
  ];

  for (const c of checks) {
    if (isPositiveSec(c.tA) && isPositiveSec(c.tB)) {
      const gapSec = c.tA - c.tB;
      const faster = Math.min(c.tA, c.tB);
      const gapPct = faster > 0 ? (gapSec / faster) * 100 : null;
      return {
        gapSec: roundNum(gapSec, 4),
        gapPct: roundNum(gapPct, 4),
        phase: c.phase,
      };
    }
  }
  return { gapSec: null, gapPct: null, phase: null };
}

function scoreFinishDuel(
  rowA: SeasonSessionResultInput | undefined,
  rowB: SeasonSessionResultInput | undefined,
): "A" | "B" | "bothDnf" | "tie" | null {
  if (!rowA || !rowB) return null;
  const stA = resolveStatus(rowA);
  const stB = resolveStatus(rowB);
  if (!stA || !stB || stA === "DNS" || stB === "DNS") return null;

  const outA = stA === "DNF" || stA === "DSQ";
  const outB = stB === "DNF" || stB === "DSQ";
  if (outA && outB) return "bothDnf";
  if (!outA && outB) return "A";
  if (outA && !outB) return "B";

  if (rowA.position === null || rowB.position === null) return null;
  if (rowA.position < rowB.position) return "A";
  if (rowB.position < rowA.position) return "B";
  return "tie";
}

function computeDriverStatsMap(dataset: SeasonOverviewDataset): Map<string, H2hDriverSeasonStats> {
  const buckets = new Map<
    string,
    {
      driverAbbr: string;
      fullName: string;
      latestRound: number;
      latestTeam: string;
      teams: Set<string>;
      rounds: Set<number>;
      racePoints: number;
      sprintPoints: number;
      wins: number;
      podiums: number;
      poles: number;
      dnfs: number;
      dns: number;
      dsq: number;
      grids: number[];
      finishes: number[];
      gridDeltas: number[];
      bestFinish: number | null;
      bestQuali: number | null;
    }
  >();

  for (const row of dataset.results) {
    let b = buckets.get(row.driverAbbr);
    if (!b) {
      b = {
        driverAbbr: row.driverAbbr,
        fullName: row.fullName || row.driverAbbr,
        latestRound: row.round,
        latestTeam: row.teamName,
        teams: new Set<string>(),
        rounds: new Set<number>(),
        racePoints: 0,
        sprintPoints: 0,
        wins: 0,
        podiums: 0,
        poles: 0,
        dnfs: 0,
        dns: 0,
        dsq: 0,
        grids: [],
        finishes: [],
        gridDeltas: [],
        bestFinish: null,
        bestQuali: null,
      };
      buckets.set(row.driverAbbr, b);
    }

    if (row.fullName && b.fullName === b.driverAbbr) {
      b.fullName = row.fullName;
    }
    if (row.teamName) {
      b.teams.add(row.teamName);
      if (row.round >= b.latestRound) {
        b.latestRound = row.round;
        b.latestTeam = row.teamName;
      }
    }
    b.rounds.add(row.round);

    if (row.sessionType === "Qualifying") {
      if (row.position !== null && row.position > 0) {
        if (row.position === 1 && !row.dsq) b.poles++;
        if (b.bestQuali === null || row.position < b.bestQuali) b.bestQuali = row.position;
      }
    } else if (row.sessionType === "Sprint") {
      if (!row.dsq) b.sprintPoints += row.points;
    } else if (row.sessionType === "Race") {
      const status = resolveStatus(row);
      if (!row.dsq) b.racePoints += row.points;
      if (status === "DNF") b.dnfs++;
      else if (status === "DNS") b.dns++;
      else if (status === "DSQ") b.dsq++;

      if (status === "FIN" && row.position !== null && row.position > 0) {
        if (row.position === 1) b.wins++;
        if (row.position <= 3) b.podiums++;
        b.finishes.push(row.position);
        if (b.bestFinish === null || row.position < b.bestFinish) b.bestFinish = row.position;
      }
      if (row.gridPosition !== null && row.gridPosition > 0) {
        b.grids.push(row.gridPosition);
        if (status === "FIN" && row.position !== null && row.position > 0) {
          b.gridDeltas.push(row.gridPosition - row.position);
        }
      }
    }
  }

  const out = new Map<string, H2hDriverSeasonStats>();
  for (const [abbr, b] of buckets) {
    out.set(abbr, {
      driverAbbr: b.driverAbbr,
      fullName: b.fullName,
      teamName: b.latestTeam,
      teamsDriven: [...b.teams].sort(),
      roundsEntered: b.rounds.size,
      points: roundNum(b.racePoints + b.sprintPoints, 2) ?? 0,
      racePoints: roundNum(b.racePoints, 2) ?? 0,
      sprintPoints: roundNum(b.sprintPoints, 2) ?? 0,
      wins: b.wins,
      podiums: b.podiums,
      poles: b.poles,
      dnfs: b.dnfs,
      dns: b.dns,
      dsq: b.dsq,
      avgGrid: roundNum(mean(b.grids), 2),
      avgFinish: roundNum(mean(b.finishes), 2),
      avgGridDelta: roundNum(mean(b.gridDeltas), 2),
      bestFinish: b.bestFinish,
      bestQuali: b.bestQuali,
    });
  }
  return out;
}

function indexRounds(dataset: SeasonOverviewDataset) {
  const map = new Map<
    number,
    {
      round: number;
      raceName: string;
      bySession: Map<string, Map<string, SeasonSessionResultInput>>;
    }
  >();

  for (const s of dataset.sessions) {
    if (!map.has(s.round)) {
      map.set(s.round, { round: s.round, raceName: s.raceName, bySession: new Map() });
    }
  }
  for (const r of dataset.results) {
    let entry = map.get(r.round);
    if (!entry) {
      entry = { round: r.round, raceName: r.raceName, bySession: new Map() };
      map.set(r.round, entry);
    }
    let sessionMap = entry.bySession.get(r.sessionType);
    if (!sessionMap) {
      sessionMap = new Map();
      entry.bySession.set(r.sessionType, sessionMap);
    }
    sessionMap.set(r.driverAbbr, r);
  }
  return [...map.values()].sort((a, b) => a.round - b.round);
}

export function computeDriverH2h(
  dataset: SeasonOverviewDataset,
  driverAInput: string,
  driverBInput: string,
  opts?: ComputeH2hOptions,
): DriverH2hComparison | null {
  const codeA = driverAInput.trim().toUpperCase();
  const codeB = driverBInput.trim().toUpperCase();
  if (!codeA || !codeB || codeA === codeB) return null;

  const statsMap = computeDriverStatsMap(dataset);
  const driverA = statsMap.get(codeA);
  const driverB = statsMap.get(codeB);
  if (!driverA || !driverB) return null;

  const teamFilterNorm = opts?.teamFilter?.trim().toLowerCase() ?? null;
  const sameTeamOnly = opts?.sameTeamOnly === true || teamFilterNorm !== null;

  const roundsData = indexRounds(dataset);
  const comparisons: H2hRoundComparison[] = [];

  let sharedRounds = 0;
  let sameTeamRounds = 0;
  let qualiWinsA = 0;
  let qualiWinsB = 0;
  let qualiTies = 0;
  const qualiGapsSec: number[] = [];
  const qualiGapsPct: number[] = [];

  let sqWinsA = 0;
  let sqWinsB = 0;
  let sqTies = 0;

  let raceWinsA = 0;
  let raceWinsB = 0;
  let raceBothDnf = 0;

  let sprintWinsA = 0;
  let sprintWinsB = 0;
  let sprintBothDnf = 0;

  for (const r of roundsData) {
    const qMap = r.bySession.get("Qualifying");
    const sqMap = r.bySession.get("Sprint Qualifying");
    const raceMap = r.bySession.get("Race");
    const sprintMap = r.bySession.get("Sprint");

    const qA = qMap?.get(codeA);
    const qB = qMap?.get(codeB);
    const sqA = sqMap?.get(codeA);
    const sqB = sqMap?.get(codeB);
    const raceA = raceMap?.get(codeA);
    const raceB = raceMap?.get(codeB);
    const sprA = sprintMap?.get(codeA);
    const sprB = sprintMap?.get(codeB);

    const anyA = raceA ?? qA ?? sprA ?? sqA;
    const anyB = raceB ?? qB ?? sprB ?? sqB;
    if (!anyA || !anyB) continue;

    const teamA = anyA.teamName || null;
    const teamB = anyB.teamName || null;
    const sameTeam = Boolean(teamA && teamB && teamA.trim().toLowerCase() === teamB.trim().toLowerCase());
    if (teamFilterNorm !== null && (!sameTeam || teamA!.trim().toLowerCase() !== teamFilterNorm)) {
      continue;
    }
    if (sameTeamOnly && !sameTeam) continue;

    sharedRounds++;
    if (sameTeam) sameTeamRounds++;

    // GP Qualifying duel & highest-shared-phase gap.
    if (qA?.position !== null && qA?.position !== undefined && qA.position > 0 && qB?.position !== null && qB?.position !== undefined && qB.position > 0) {
      if (qA.position < qB.position) qualiWinsA++;
      else if (qB.position < qA.position) qualiWinsB++;
      else qualiTies++;
    }
    const qGap = compareQualiPhaseTime(qA, qB);
    if (qGap.gapSec !== null) qualiGapsSec.push(qGap.gapSec);
    if (qGap.gapPct !== null) qualiGapsPct.push(qGap.gapPct);

    // Sprint Qualifying duel.
    if (sqA?.position !== null && sqA?.position !== undefined && sqA.position > 0 && sqB?.position !== null && sqB?.position !== undefined && sqB.position > 0) {
      if (sqA.position < sqB.position) sqWinsA++;
      else if (sqB.position < sqA.position) sqWinsB++;
      else sqTies++;
    }

    // GP Race duel.
    const rDuel = scoreFinishDuel(raceA, raceB);
    if (rDuel === "A") raceWinsA++;
    else if (rDuel === "B") raceWinsB++;
    else if (rDuel === "bothDnf") raceBothDnf++;

    // Sprint duel.
    const sDuel = scoreFinishDuel(sprA, sprB);
    if (sDuel === "A") sprintWinsA++;
    else if (sDuel === "B") sprintWinsB++;
    else if (sDuel === "bothDnf") sprintBothDnf++;

    const ptsA = ((raceA && !raceA.dsq ? raceA.points : 0) + (sprA && !sprA.dsq ? sprA.points : 0));
    const ptsB = ((raceB && !raceB.dsq ? raceB.points : 0) + (sprB && !sprB.dsq ? sprB.points : 0));

    comparisons.push({
      round: r.round,
      raceName: r.raceName,
      sameTeam,
      teamA,
      teamB,
      qualiPosA: qA?.position ?? null,
      qualiPosB: qB?.position ?? null,
      qualiGapSec: qGap.gapSec,
      qualiGapPct: qGap.gapPct,
      qualiPhase: qGap.phase,
      sprintQualiPosA: sqA?.position ?? null,
      sprintQualiPosB: sqB?.position ?? null,
      gridA: raceA?.gridPosition ?? null,
      gridB: raceB?.gridPosition ?? null,
      racePosA: raceA?.position ?? null,
      racePosB: raceB?.position ?? null,
      raceStatusA: resolveStatus(raceA),
      raceStatusB: resolveStatus(raceB),
      sprintPosA: sprA?.position ?? null,
      sprintPosB: sprB?.position ?? null,
      sprintStatusA: resolveStatus(sprA),
      sprintStatusB: resolveStatus(sprB),
      pointsA: roundNum(ptsA, 2) ?? 0,
      pointsB: roundNum(ptsB, 2) ?? 0,
    });
  }

  return {
    driverA,
    driverB,
    sharedRounds,
    sameTeamRounds,
    qualifying: {
      winsA: qualiWinsA,
      winsB: qualiWinsB,
      ties: qualiTies,
      total: qualiWinsA + qualiWinsB + qualiTies,
      medianGapSec: roundNum(median(qualiGapsSec), 4),
      meanGapSec: roundNum(mean(qualiGapsSec), 4),
      medianGapPct: roundNum(median(qualiGapsPct), 4),
      meanGapPct: roundNum(mean(qualiGapsPct), 4),
      gapSamples: qualiGapsSec.length,
    },
    sprintQualifying: {
      winsA: sqWinsA,
      winsB: sqWinsB,
      ties: sqTies,
      total: sqWinsA + sqWinsB + sqTies,
    },
    race: {
      winsA: raceWinsA,
      winsB: raceWinsB,
      bothDnf: raceBothDnf,
      total: raceWinsA + raceWinsB + raceBothDnf,
    },
    sprint: {
      winsA: sprintWinsA,
      winsB: sprintWinsB,
      bothDnf: sprintBothDnf,
      total: sprintWinsA + sprintWinsB + sprintBothDnf,
    },
    rounds: comparisons,
  };
}

export function buildSeasonH2hCatalog(dataset: SeasonOverviewDataset): SeasonH2hCatalog {
  const statsMap = computeDriverStatsMap(dataset);
  const drivers = [...statsMap.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.wins - a.wins ||
      (a.driverAbbr < b.driverAbbr ? -1 : a.driverAbbr > b.driverAbbr ? 1 : 0),
  );

  const roundsData = indexRounds(dataset);
  const pairKeys = new Map<string, { teamName: string; a: string; b: string }>();

  for (const r of roundsData) {
    // Use GP Race or Qualifying entries per round so FP1 rookies never appear.
    const teamDrivers = new Map<string, Set<string>>();
    const collect = (m: Map<string, SeasonSessionResultInput> | undefined) => {
      if (!m) return;
      for (const row of m.values()) {
        if (!row.teamName) continue;
        let set = teamDrivers.get(row.teamName);
        if (!set) {
          set = new Set();
          teamDrivers.set(row.teamName, set);
        }
        set.add(row.driverAbbr);
      }
    };
    collect(r.bySession.get("Race"));
    collect(r.bySession.get("Qualifying"));

    for (const [teamName, set] of teamDrivers) {
      const list = [...set].sort();
      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const d1 = list[i]!;
          const d2 = list[j]!;
          const key = `${teamName}::${d1}::${d2}`;
          if (!pairKeys.has(key)) {
            pairKeys.set(key, { teamName, a: d1, b: d2 });
          }
        }
      }
    }
  }

  const summaries: TeammatePairSummary[] = [];
  for (const p of pairKeys.values()) {
    const s1 = statsMap.get(p.a);
    const s2 = statsMap.get(p.b);
    if (!s1 || !s2) continue;

    // Order (A, B) with the higher season-points driver first.
    const first =
      s1.points > s2.points || (s1.points === s2.points && s1.driverAbbr < s2.driverAbbr)
        ? s1
        : s2;
    const second = first === s1 ? s2 : s1;

    const comp = computeDriverH2h(dataset, first.driverAbbr, second.driverAbbr, {
      sameTeamOnly: true,
      teamFilter: p.teamName,
    });
    if (!comp || comp.sharedRounds === 0) continue;

    let pointsA = 0;
    let pointsB = 0;
    for (const rr of comp.rounds) {
      pointsA += rr.pointsA;
      pointsB += rr.pointsB;
    }

    summaries.push({
      teamName: p.teamName,
      driverA: first.driverAbbr,
      driverB: second.driverAbbr,
      fullNameA: first.fullName,
      fullNameB: second.fullName,
      sharedTeamRounds: comp.sharedRounds,
      isPrimaryForTeam: false,
      qualiWinsA: comp.qualifying.winsA,
      qualiWinsB: comp.qualifying.winsB,
      qualiMedianGapSec: comp.qualifying.medianGapSec,
      qualiMedianGapPct: comp.qualifying.medianGapPct,
      raceWinsA: comp.race.winsA,
      raceWinsB: comp.race.winsB,
      raceBothDnf: comp.race.bothDnf,
      pointsA: roundNum(pointsA, 2) ?? 0,
      pointsB: roundNum(pointsB, 2) ?? 0,
    });
  }

  // Mark the highest-shared-round pair for each team as primary.
  const bestByTeam = new Map<string, TeammatePairSummary>();
  for (const s of summaries) {
    const cur = bestByTeam.get(s.teamName);
    if (
      !cur ||
      s.sharedTeamRounds > cur.sharedTeamRounds ||
      (s.sharedTeamRounds === cur.sharedTeamRounds && s.pointsA + s.pointsB > cur.pointsA + cur.pointsB)
    ) {
      bestByTeam.set(s.teamName, s);
    }
  }
  for (const best of bestByTeam.values()) {
    best.isPrimaryForTeam = true;
  }

  summaries.sort((a, b) => {
    if (a.isPrimaryForTeam !== b.isPrimaryForTeam) return a.isPrimaryForTeam ? -1 : 1;
    const ptsDiff = b.pointsA + b.pointsB - (a.pointsA + a.pointsB);
    if (Math.abs(ptsDiff) > 1e-6) return ptsDiff;
    if (b.sharedTeamRounds !== a.sharedTeamRounds) return b.sharedTeamRounds - a.sharedTeamRounds;
    return a.teamName < b.teamName ? -1 : a.teamName > b.teamName ? 1 : 0;
  });

  return {
    season: dataset.season,
    totalRounds: roundsData.length,
    drivers,
    teammatePairs: summaries,
  };
}
