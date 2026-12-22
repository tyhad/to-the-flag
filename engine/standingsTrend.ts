/**
 * Pure Season Standings Trend engine (cumulative WDC & WCC progression per round).
 * Reuses F1 countback ordering from `./countback`. No I/O, no DOM, no `new Date(`.
 */
import { addPosition, compareStanding, emptyCounts, type PositionCounts } from "./countback";
import type { SeasonOverviewDataset } from "./weekendTypes";

export interface StandingsRoundMeta {
  round: number;
  raceName: string;
  hasSprint: boolean;
}

export interface StandingsTrendPoint {
  round: number;
  points: number;
  roundPoints: number;
  rank: number;
  gapToLeader: number;
}

export interface StandingsTrendSeries {
  id: string;
  label: string;
  fullName: string;
  teamName: string;
  currentPoints: number;
  currentRank: number;
  wins: number;
  podiums: number;
  lastFive: number[];
  points: StandingsTrendPoint[];
}

export interface StandingsTrendResult {
  season: number;
  rounds: StandingsRoundMeta[];
  drivers: StandingsTrendSeries[];
  constructors: StandingsTrendSeries[];
}

interface Acc {
  id: string;
  label: string;
  fullName: string;
  teamName: string;
  points: number;
  counts: PositionCounts;
  wins: number;
  podiums: number;
  history: StandingsTrendPoint[];
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function rankAccs(accs: Map<string, Acc>): Acc[] {
  return [...accs.values()].sort(
    (a, b) => compareStanding(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

export function computeStandingsTrend(dataset: SeasonOverviewDataset): StandingsTrendResult {
  const scoringRows = dataset.results.filter(
    (r) => r.sessionType === "Race" || r.sessionType === "Sprint",
  );

  const roundMap = new Map<number, StandingsRoundMeta>();
  for (const r of scoringRows) {
    let meta = roundMap.get(r.round);
    if (!meta) {
      meta = { round: r.round, raceName: r.raceName, hasSprint: false };
      roundMap.set(r.round, meta);
    }
    if (r.sessionType === "Sprint") meta.hasSprint = true;
  }
  const rounds = [...roundMap.values()].sort((a, b) => a.round - b.round);

  if (rounds.length === 0) {
    return { season: dataset.season, rounds: [], drivers: [], constructors: [] };
  }

  // Register every driver & constructor appearing in scoring sessions so series align across all rounds.
  const driverAccs = new Map<string, Acc>();
  const constructorAccs = new Map<string, Acc>();
  const driverLatestRound = new Map<string, number>();

  for (const r of scoringRows) {
    const prevRound = driverLatestRound.get(r.driverAbbr) ?? -1;
    let dAcc = driverAccs.get(r.driverAbbr);
    if (!dAcc) {
      dAcc = {
        id: r.driverAbbr,
        label: r.driverAbbr,
        fullName: r.fullName || r.driverAbbr,
        teamName: r.teamName,
        points: 0,
        counts: emptyCounts(),
        wins: 0,
        podiums: 0,
        history: [],
      };
      driverAccs.set(r.driverAbbr, dAcc);
    }
    if (r.fullName && dAcc.fullName === dAcc.id) {
      dAcc.fullName = r.fullName;
    }
    if (r.teamName && r.round >= prevRound) {
      dAcc.teamName = r.teamName;
      driverLatestRound.set(r.driverAbbr, r.round);
    }

    if (r.teamName && !constructorAccs.has(r.teamName)) {
      constructorAccs.set(r.teamName, {
        id: r.teamName,
        label: r.teamName,
        fullName: r.teamName,
        teamName: r.teamName,
        points: 0,
        counts: emptyCounts(),
        wins: 0,
        podiums: 0,
        history: [],
      });
    }
  }

  const rowsByRound = new Map<number, typeof scoringRows>();
  for (const r of scoringRows) {
    let list = rowsByRound.get(r.round);
    if (!list) {
      list = [];
      rowsByRound.set(r.round, list);
    }
    list.push(r);
  }

  for (const roundMeta of rounds) {
    const roundRows = rowsByRound.get(roundMeta.round) ?? [];
    const driverRoundPts = new Map<string, number>();
    const teamRoundPts = new Map<string, number>();

    for (const r of roundRows) {
      const pts = r.dsq ? 0 : r.points;
      const dAcc = driverAccs.get(r.driverAbbr)!;
      dAcc.points += pts;
      driverRoundPts.set(r.driverAbbr, (driverRoundPts.get(r.driverAbbr) ?? 0) + pts);

      const cAcc = r.teamName ? constructorAccs.get(r.teamName) : undefined;
      if (cAcc) {
        cAcc.points += pts;
        teamRoundPts.set(r.teamName, (teamRoundPts.get(r.teamName) ?? 0) + pts);
      }

      if (r.sessionType === "Race" && !r.dsq && !r.dnf && !r.dns && r.position !== null && r.position > 0) {
        addPosition(dAcc.counts.race, r.position);
        if (r.position === 1) dAcc.wins++;
        if (r.position <= 3) dAcc.podiums++;

        if (cAcc) {
          addPosition(cAcc.counts.race, r.position);
          if (r.position === 1) cAcc.wins++;
          if (r.position <= 3) cAcc.podiums++;
        }
      }
    }

    const rankedDrivers = rankAccs(driverAccs);
    const driverLeaderPts = rankedDrivers[0]?.points ?? 0;
    rankedDrivers.forEach((acc, i) => {
      acc.history.push({
        round: roundMeta.round,
        points: round2(acc.points),
        roundPoints: round2(driverRoundPts.get(acc.id) ?? 0),
        rank: i + 1,
        gapToLeader: round2(Math.max(0, driverLeaderPts - acc.points)),
      });
    });

    const rankedTeams = rankAccs(constructorAccs);
    const teamLeaderPts = rankedTeams[0]?.points ?? 0;
    rankedTeams.forEach((acc, i) => {
      acc.history.push({
        round: roundMeta.round,
        points: round2(acc.points),
        roundPoints: round2(teamRoundPts.get(acc.id) ?? 0),
        rank: i + 1,
        gapToLeader: round2(Math.max(0, teamLeaderPts - acc.points)),
      });
    });
  }

  const toSeries = (accs: Map<string, Acc>): StandingsTrendSeries[] =>
    rankAccs(accs).map((acc, i) => ({
      id: acc.id,
      label: acc.label,
      fullName: acc.fullName,
      teamName: acc.teamName,
      currentPoints: round2(acc.points),
      currentRank: i + 1,
      wins: acc.wins,
      podiums: acc.podiums,
      lastFive: acc.history.slice(-5).map((p) => p.roundPoints),
      points: acc.history,
    }));

  return {
    season: dataset.season,
    rounds,
    drivers: toSeries(driverAccs),
    constructors: toSeries(constructorAccs),
  };
}
