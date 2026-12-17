import type { League, LeagueStanding } from '../models/League.ts';
import type { Match } from '../models/Match.ts';
import { createRng, randomInt } from '../generators/random.ts';
import { leagueConfig } from './config.ts';
import type { TableTiebreak } from '../career/leagueCatalog.ts';

function emptyStanding(teamId: string): LeagueStanding {
  return { teamId, played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, goalDifference: 0, points: 0, position: 0, qualified: false, relegated: false };
}

function accumulate(rows: Map<string, LeagueStanding>, matches: readonly Match[]): void {
  for (const match of matches) {
    if (match.status !== 'finished' || !match.score) continue;
    const home = rows.get(match.homeTeamId);
    const away = rows.get(match.awayTeamId);
    if (!home || !away) continue;
    home.played++; away.played++;
    home.goalsFor += match.score.home; home.goalsAgainst += match.score.away;
    away.goalsFor += match.score.away; away.goalsAgainst += match.score.home;
    if (match.score.home === match.score.away) {
      home.draws++; away.draws++;
      home.points += leagueConfig.drawPoints; away.points += leagueConfig.drawPoints;
    } else {
      const winner = match.score.home > match.score.away ? home : away;
      const loser = winner === home ? away : home;
      winner.wins++; loser.losses++; winner.points += leagueConfig.winPoints;
    }
  }
  for (const row of rows.values()) row.goalDifference = row.goalsFor - row.goalsAgainst;
}

function fairPlay(matches: readonly Match[]) {
  const scores = new Map<string, number>();
  for (const match of matches) {
    const cautions = new Map<string, number>();
    for (const event of match.events) {
      if (event.type !== 'card') continue;
      const previous = cautions.get(event.playerId) ?? 0;
      if (event.card === 'yellow') cautions.set(event.playerId, previous + 1);
      const penalty = event.card === 'yellow' ? 1 : previous >= 2 ? 0 : 3;
      scores.set(event.teamId, (scores.get(event.teamId) ?? 0) + penalty);
    }
  }
  return scores;
}

function tiedGoalDifference(miniTable: Map<string, LeagueStanding>, matches: readonly Match[]) {
  const tied = new Map<number, LeagueStanding[]>();
  for (const row of miniTable.values()) {
    const rows = tied.get(row.points) ?? [];
    rows.push(row);
    tied.set(row.points, rows);
  }
  const difference = new Map<string, number>();
  for (const rows of tied.values()) {
    if (rows.length === 1 || tied.size === 1) {
      for (const row of rows) difference.set(row.teamId, row.goalDifference);
      continue;
    }
    const mini = new Map(rows.map(({ teamId }) => [teamId, emptyStanding(teamId)]));
    accumulate(mini, matches);
    for (const row of mini.values()) difference.set(row.teamId, row.goalDifference);
  }
  return difference;
}

interface StandingsOptions {
  mode?: TableTiebreak;
  round?: readonly Match[];
  cards?: false;
}

export function calculateStandings(league: League, seed: number, options: StandingsOptions = {}): LeagueStanding[] {
  const tiebreaks = league.rules.tiebreaks ?? ['wins', 'goalDifference', 'goalsFor'] as const;
  const mode = options.mode ?? league.rules.tableTiebreak;
  const primaryOrder = (a: LeagueStanding, b: LeagueStanding) => {
    if (a.points !== b.points) return b.points - a.points;
    if (mode === 'rfef') return 0;
    for (const key of tiebreaks) if (a[key] !== b[key]) return b[key] - a[key];
    return 0;
  };
  const rng = createRng(seed);
  let finishedMatches: Match[] | undefined;
  const matches = () => finishedMatches ??= league.schedule.flatMap((round) => round.matches.filter(({ status }) => status === 'finished'));
  const previous = new Map(options.round ? league.standings.map((row) => [row.teamId, row]) : []);
  const rows = new Map(league.teams.map(({ id }) => [id, previous.has(id) ? { ...previous.get(id)! } : emptyStanding(id)]));
  accumulate(rows, options.round ?? matches());
  const lottery = [...rows.keys()].sort();
  for (let index = lottery.length - 1; index > 0; index--) {
    const other = randomInt(rng, 0, index);
    [lottery[index], lottery[other]] = [lottery[other], lottery[index]];
  }
  const lotteryRank = new Map(lottery.map((id, index) => [id, index]));
  const sorted = [...rows.values()].sort(primaryOrder);
  const result: LeagueStanding[] = [];
  let cards: Map<string, { red: number; yellow: number }> | undefined;
  let fairPlayScores: Map<string, number> | undefined;
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && primaryOrder(sorted[start], sorted[end]) === 0) end++;
    if (end === start + 1) {
      result.push(sorted[start]);
      start = end;
      continue;
    }
    const group = sorted.slice(start, end);
    const miniTable = new Map(group.map((row) => [row.teamId, emptyStanding(row.teamId)]));
    const compareHeadToHead = !mode || mode === 'rfef' || mode !== 'cards' && group.length === 2;
    if (compareHeadToHead) accumulate(miniTable, matches());
    if (mode === 'rfef' && options.cards !== false) fairPlayScores ??= fairPlay(matches());
    if (mode && mode !== 'rfef' && options.cards !== false && !cards) {
      cards = new Map();
      for (const match of matches()) for (const event of match.events) {
        if (event.type !== 'card') continue;
        const count = cards.get(event.teamId) ?? { red: 0, yellow: 0 };
        count[event.card]++;
        cards.set(event.teamId, count);
      }
    }
    const completedMiniTable = mode === 'rfef' && [...miniTable.values()].every((row) => row.played === (group.length - 1) * 2);
    const subgroupDifference = completedMiniTable && group.length > 2 ? tiedGoalDifference(miniTable, matches()) : undefined;
    group.sort((a, b) => {
      const h2hA = miniTable.get(a.teamId)!;
      const h2hB = miniTable.get(b.teamId)!;
      if (mode === 'rfef') {
        const goals = (row: LeagueStanding) => subgroupDifference?.get(row.teamId) ?? row.goalDifference;
        return (completedMiniTable ? (group.length > 2 ? h2hB.points - h2hA.points : 0) || goals(h2hB) - goals(h2hA) : 0)
          || tiebreaks.reduce((order, key) => order || b[key] - a[key], 0)
          || (fairPlayScores?.get(a.teamId) ?? 0) - (fairPlayScores?.get(b.teamId) ?? 0)
          || lotteryRank.get(a.teamId)! - lotteryRank.get(b.teamId)!;
      }
      const headToHead = (mode === 'head-to-head-goals' ? 0 : h2hB.points - h2hA.points)
        || h2hB.goalDifference - h2hA.goalDifference || (!mode ? h2hB.goalsFor - h2hA.goalsFor : 0);
      return headToHead || (cards?.get(a.teamId)?.red ?? 0) - (cards?.get(b.teamId)?.red ?? 0)
        || (cards?.get(a.teamId)?.yellow ?? 0) - (cards?.get(b.teamId)?.yellow ?? 0)
        || lotteryRank.get(a.teamId)! - lotteryRank.get(b.teamId)!;
    });
    result.push(...group);
    start = end;
  }
  return result.map((row, index) => ({
    ...row, position: index + 1,
    qualified: index < league.rules.qualificationSpots,
    relegated: index >= result.length - league.rules.relegationSpots,
  }));
}
