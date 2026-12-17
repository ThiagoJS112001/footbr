import type { League, LeagueRound, LeagueStanding, Match } from '../models';
import type { LeagueGroup, LeaguePhases } from '../models/League';
import { regionalGroups } from '../career/brazil';
import { currentPyramidVersion, pyramidFirstYear, roundRobinRounds, serieBPlayoffs, serieCFormat, serieDFormat } from '../career/leagueCatalog';
import type { LeagueDefinition, PyramidVersion } from '../career/leagueCatalog';
import { pyramidDates } from '../career/pyramidCalendar';
import { generateSchedule } from './calendar';
import { calculateStandings } from './standings';
import { penaltyShootout } from './penalties';

export const phaseNames = {
  groups: 'Fase de grupos', first: 'Primeira fase', quadrangulars: 'Quadrangulares',
  second: 'Segunda fase', third: 'Terceira fase', roundOf16: 'Oitavas de final',
  quarterfinals: 'Quartas de final', playoffs: 'Playoffs de acesso', semifinals: 'Semifinais', final: 'Final',
};

type Pair = readonly [string, string];
const eliminationStages = new Map([[64, phaseNames.second], [32, phaseNames.third], [16, phaseNames.roundOf16], [8, phaseNames.quarterfinals]]);

const isFinished = (round: LeagueRound) => round.matches.every(({ status }) => status === 'finished');
const dateFor = (phases: LeaguePhases) => {
  const { kind, year, finalRound } = phases;
  if (kind === 'BR-B') return [...pyramidDates(phases.groupRounds, 78, 322, year === pyramidFirstYear ? [174, 205] : undefined), 326, 330];
  return pyramidDates(finalRound, 93, kind === 'BR-D' ? 254 : 303, year === pyramidFirstYear ? [169, 190] : undefined);
};

function groupSchedule(groups: LeagueGroup[], legs: 1 | 2, phase: string, dates: readonly number[], offset = 0): LeagueRound[] {
  const schedules = groups.map(({ teamIds }) => generateSchedule(teamIds, legs));
  return schedules[0].map((_, index) => ({
    round: offset + index + 1, day: dates[offset + index], phase,
    matches: schedules.flatMap((schedule) => schedule[index].matches.map((match) => ({ ...match, id: `${offset}-${match.id}` }))),
  }));
}

export function setupLeaguePhases(league: League, definition: LeagueDefinition, year: number, version: PyramidVersion): League {
  const group = (id: string, teamIds: string[], advance: number, relegate = 0): LeagueGroup => ({ id, teamIds, advance, relegate });
  const ids = league.teams.map(({ id }) => id);
  let phases: LeaguePhases;
  let legs = definition.legs;
  if (league.id === 'BR-D') {
    const rules = serieDFormat;
    legs = rules.groupLegs;
    const groupRounds = roundRobinRounds(rules.groupSize, legs);
    const knockoutSize = league.teams.length / rules.groupSize * rules.advancePerGroup;
    if (!eliminationStages.has(knockoutSize) || league.teams.length % (rules.groupSize * 2)
      || rules.advancePerGroup > rules.groupSize || rules.advancePerGroup < 1) throw new Error('Configuração dos grupos da Série D inválida.');
    phases = { kind: 'BR-D', year, groupRounds, finalRound: groupRounds + 2 * Math.log2(knockoutSize),
      groups: regionalGroups(league.teams, rules.groupSize, rules.federationLimit)
        .map((teams, index) => group(`A${index + 1}`, teams.map(({ id }) => id), rules.advancePerGroup)) };
  } else if (league.id === 'BR-C') {
    const format = serieCFormat(year, version);
    const { groupCount, laterStages } = format;
    const size = ids.length / groupCount;
    const advance = laterStages?.advancePerGroup ?? league.rules.promotionSpots / groupCount;
    const relegate = league.rules.relegationSpots / groupCount;
    if (!Number.isInteger(size) || size < 2
      || !Number.isInteger(advance) || !Number.isInteger(relegate) || advance + relegate > size) {
      throw new Error('Configuração dos grupos da Série C inválida.');
    }
    if (laterStages) {
      const seeds = laterStages.groups.flat();
      const groupSize = laterStages.groups[0]?.length ?? 0;
      if (groupSize < 2 || laterStages.groups.some((seeds) => seeds.length !== groupSize)
        || laterStages.promotionPerGroup > groupSize || league.rules.promotionSpots > 0
          && laterStages.promotionPerGroup * laterStages.groups.length !== league.rules.promotionSpots
        || laterStages.title === 'two-leg-final' && laterStages.groups.length !== 2
        || seeds.length !== advance * groupCount || new Set(seeds.map((seed) => seed.join(':'))).size !== seeds.length
        || seeds.some(([group, position]) => group < 0 || group >= groupCount || position < 0 || position >= advance)) {
        throw new Error('Configuração das fases decisivas da Série C inválida.');
      }
    }
    const groups = format.groupFormation === 'geographic' ? regionalGroups(league.teams, size, size)
      : Array.from({ length: groupCount }, (_, index) => league.teams.filter((_, slot) => slot % groupCount === index));
    const groupRounds = roundRobinRounds(size, legs);
    const laterRounds = laterStages ? roundRobinRounds(laterStages.groups[0].length, laterStages.legs)
      + (laterStages.title === 'two-leg-final' ? 2 : 0) : 0;
    phases = { kind: year === pyramidFirstYear ? 'BR-C-2027' : 'BR-C-grupos', year, version, groupRounds,
      finalRound: groupRounds + laterRounds, groups: groups.map((teams, index) => group(
        groupCount === 1 ? phaseNames.first : `Grupo ${String.fromCharCode(65 + index)}`, teams.map(({ id }) => id),
        advance, relegate)) };
  } else if (league.id === 'BR-B' && league.rules.promotionSpots) {
    const groupRounds = roundRobinRounds(ids.length, legs);
    phases = { kind: 'BR-B', year, version, groupRounds, finalRound: groupRounds + 2, groups: [group('Pontos corridos', ids, 0, league.rules.relegationSpots)] };
  } else return league;
  const title = phases.groups.length > 1 ? phaseNames.groups : phaseNames.first;
  return { ...league, phases, schedule: groupSchedule(phases.groups, legs, title, dateFor(phases)) };
}

export const regularPhaseRounds = (league: League) => league.phases?.groupRounds ?? league.schedule.length;
export const financialRounds = (league: League) => league.id === 'BR-C' && league.phases
  ? league.phases.finalRound : regularPhaseRounds(league);
export const leagueComplete = (league: League) => league.schedule.length === (league.phases?.finalRound ?? league.schedule.length)
  && league.schedule.every(isFinished);

export const serieCLeagueFormat = (league: League) => league.id === 'BR-C' && league.phases
  ? serieCFormat(league.phases.year, league.phases.version ?? currentPyramidVersion) : undefined;

export function groupStandings(league: League, group: LeagueGroup, seed: number, quadrangular = false): LeagueStanding[] {
  const ids = new Set(group.teamIds);
  const rounds = quadrangular ? league.schedule.filter((round) => round.phase === phaseNames.quadrangulars)
    : league.schedule.slice(0, regularPhaseRounds(league));
  return calculateStandings({ ...league, teams: league.teams.filter((team) => ids.has(team.id)),
    schedule: rounds.map((round) => ({ ...round, matches: round.matches.filter((match) => ids.has(match.homeTeamId)) })),
    rules: { ...league.rules, qualificationSpots: group.advance, relegationSpots: group.relegate } }, seed,
  { mode: quadrangular ? 'head-to-head-goals' : serieCLeagueFormat(league)?.tableTiebreak ?? 'head-to-head-goals' });
}

export const promotedClubs = (league: League) => league.rules.promotionSpots
  ? league.phases ? league.phases.promoted ?? [] : league.standings.slice(0, league.rules.promotionSpots).map(({ teamId }) => teamId) : [];
export const relegatedClubs = (league: League) => league.rules.relegationSpots
  ? league.phases ? league.phases.relegated ?? [] : league.standings.slice(-league.rules.relegationSpots).map(({ teamId }) => teamId) : [];

const seededPairs = (ids: string[], order: readonly (readonly [number, number])[]): Pair[] =>
  order.map(([high, low]) => [ids[high], ids[low]]);
const sortedBy = (ids: string[], ranking: LeagueStanding[]) => ranking.map(({ teamId }) => teamId).filter((id) => ids.includes(id));
const consecutivePairs = (ids: string[]) => Array.from({ length: ids.length / 2 }, (_, i): Pair => [ids[i * 2], ids[i * 2 + 1]]);
const crossGroups = (ids: string[]) => Array.from({ length: ids.length / 8 }, (_, i) => seededPairs(ids.slice(i * 8, i * 8 + 8),
  [[0, 5], [1, 4], [2, 7], [3, 6]])).flat();

function appendTies(league: League, stages: { phase: string; pairs: Pair[] }[]) {
  const dates = dateFor(league.phases!);
  const offset = league.schedule.length;
  const rounds = ([1, 2] as const).map((leg): LeagueRound => ({
    round: offset + leg, day: dates[offset + leg - 1], phase: stages.length === 1 ? stages[0].phase : phaseNames.semifinals, leg,
    matches: stages.flatMap(({ phase, pairs }) => pairs.map(([favorite, opponent], index): Match => ({
      id: `${league.id}-${offset}-${phase === phaseNames.playoffs ? 'playoff-' : ''}${index + 1}-${leg}`,
      homeTeamId: leg === 1 ? opponent : favorite, awayTeamId: leg === 1 ? favorite : opponent,
      status: 'scheduled', score: null, events: [], statistics: null, homeLineup: null, awayLineup: null,
    }))),
  }));
  league.schedule = [...league.schedule, ...rounds];
}

export const fixturePhase = (round: LeagueRound, match: Pick<Match, 'id'>) => round.leg && match.id.includes('-playoff-') ? phaseNames.playoffs : round.phase;
export const aggregateScore = (first: Match, second: Match) => first.score && second.score
  ? { home: first.score.away + second.score.home, away: first.score.home + second.score.away } : null;

function decideTies(league: League, round: LeagueRound, seed: number, restore: boolean) {
  const first = league.schedule[round.round - 2];
  const teams = new Map(league.teams.map((team) => [team.id, team]));
  const matches = round.matches.map((match, index) => {
    const score = aggregateScore(first.matches[index], match)!;
    const tiebreak = league.phases!.kind === 'BR-B' ? serieBPlayoffs.tiebreak
      : league.phases!.kind === 'BR-D' ? fixturePhase(round, match) === phaseNames.playoffs ? serieDFormat.playoffTiebreak : serieDFormat.tiebreak
      : serieCLeagueFormat(league)?.laterStages?.finalTiebreak;
    const favorite = teams.get(match.homeTeamId)!;
    const opponent = teams.get(match.awayTeamId)!;
    const shootout = score.home === score.away && tiebreak === 'penalties';
    const result = shootout ? restore ? {
      penalties: match.penalties,
      winnerTeamId: match.penalties ? match.penalties.home > match.penalties.away ? favorite.id : opponent.id : undefined,
    } : penaltyShootout(favorite, opponent, (seed ^ Math.imul(round.round * 100 + index + 1, 0x9e3779b9)) >>> 0)
      : { winnerTeamId: score.home >= score.away ? favorite.id : opponent.id };
    if (restore && (!result.winnerTeamId || result.winnerTeamId !== match.winnerTeamId || shootout !== !!match.penalties
      || match.penalties && match.penalties.home === match.penalties.away)) throw new Error('Desempate inválido no save.');
    return { ...match, ...result };
  });
  league.schedule = league.schedule.map((entry) => entry.round === round.round ? { ...round, matches } : entry);
  return { winners: matches.map(({ winnerTeamId }) => winnerTeamId!),
    losers: matches.map((match) => match.winnerTeamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId) };
}

function rankFinal(league: League, leaders: string[]) {
  const ranks = new Map(leaders.map((id, index) => [id, index]));
  const promoted = new Set(promotedClubs(league));
  const relegated = new Set(relegatedClubs(league));
  league.standings = [...league.standings].sort((a, b) => (ranks.get(a.teamId) ?? Infinity) - (ranks.get(b.teamId) ?? Infinity) || a.position - b.position)
    .map((row, index) => ({ ...row, position: index + 1, qualified: promoted.has(row.teamId), relegated: relegated.has(row.teamId) }));
}

function phaseRanking(league: League, seed: number, round?: LeagueRound) {
  const serieB = league.id === 'BR-B' && league.phases?.version !== 1;
  const rules = { ...league.rules, qualificationSpots: serieB ? serieBPlayoffs.directSpots : 0,
    relegationSpots: serieB ? league.rules.relegationSpots : 0 };
  return calculateStandings({ ...league, rules }, seed, {
    mode: serieB ? 'head-to-head-goals' : 'cards', round: league.standings.length ? round?.matches : undefined,
  });
}

/** Transição de fase acionada depois da rodada, inclusive ao reconstruir o calendário de um save. */
export function closeLeagueRound(previous: League, roundNumber: number, seed: number, restore = false): League {
  const round = previous.schedule[roundNumber - 1];
  if (!previous.phases) return { ...previous, standings: calculateStandings(previous, seed,
    { round: previous.standings.length ? round.matches : undefined }) };
  const phases = { ...previous.phases };
  const league = { ...previous, phases };
  const { kind, groupRounds } = phases;
  const laterStages = serieCLeagueFormat(league)?.laterStages;
  if (roundNumber <= groupRounds || kind === 'BR-D') league.standings = phaseRanking(league, seed, round);
  if (!isFinished(round)) return league;

  if (roundNumber === groupRounds) {
    const groups = phases.groups.map((group) => groupStandings(league, group, seed).map(({ teamId }) => teamId));
    phases.relegated = groups.flatMap((ids, i) => phases.groups[i].relegate ? ids.slice(-phases.groups[i].relegate) : []);
    if (kind === 'BR-B') {
      const ids = groups[0];
      const standing = new Map(league.standings.map((row) => [row.teamId, row]));
      league.standings = ids.map((id, index) => ({ ...standing.get(id)!, position: index + 1, qualified: index < serieBPlayoffs.directSpots,
        relegated: phases.relegated!.includes(id) }));
      phases.promoted = ids.slice(0, serieBPlayoffs.directSpots);
      appendTies(league, [{ phase: phaseNames.playoffs, pairs: seededPairs(ids, serieBPlayoffs.pairings) }]);
    } else if (laterStages) {
      phases.quadrangulars = laterStages.groups.map((seeds, index) => ({
        id: `Quadrangular ${index + 1}`, teamIds: seeds.map(([group, position]) => groups[group][position]),
        advance: league.rules.promotionSpots || phases.version === 1 ? laterStages.promotionPerGroup : 0, relegate: 0,
      }));
      league.schedule = [...league.schedule, ...groupSchedule(phases.quadrangulars, laterStages.legs, phaseNames.quadrangulars, dateFor(phases), groupRounds)];
    } else if (kind === 'BR-C-grupos') {
      phases.promoted = groups.flatMap((ids, i) => ids.slice(0, phases.groups[i].advance));
      const leaders = sortedBy(groups.map((ids) => ids[0]), league.standings);
      rankFinal(league, [...leaders, ...sortedBy(phases.promoted.filter((id) => !leaders.includes(id)), league.standings)]);
    } else {
      const pairs = Array.from({ length: groups.length / 2 }, (_, i) => {
        const [a, b] = groups.slice(i * 2, i * 2 + 2);
        const places = serieDFormat.advancePerGroup;
        return Array.from({ length: places }, (_, j): Pair => {
          const rank = j % Math.ceil(places / 2);
          const opposite = places - 1 - rank;
          const [home, away] = (rank + Math.floor(j / Math.ceil(places / 2))) % 2 ? [b, a] : [a, b];
          return [home[rank], away[opposite]];
        });
      }).flat();
      const phase = eliminationStages.get(pairs.length * 2)!;
      if (phase !== phaseNames.second) phases.guaranteed = pairs.flat();
      appendTies(league, [{ phase, pairs }]);
    }
    return league;
  }
  if (laterStages && roundNumber === groupRounds + roundRobinRounds(laterStages.groups[0].length, laterStages.legs)) {
    const ranks = phases.quadrangulars!.map((group) => groupStandings(league, group, seed, true).map(({ teamId }) => teamId));
    phases.promoted = ranks.flatMap((ids) => ids.slice(0, laterStages.promotionPerGroup));
    const campaign = phases.version === 1 ? phaseRanking(league, seed)
      : calculateStandings({ ...league, rules: { ...league.rules, tiebreaks: ['wins', 'goalDifference'] } }, seed, { mode: 'cards', cards: false });
    const finalists = sortedBy(ranks.map((ids) => ids[0]), campaign);
    if (laterStages.title === 'two-leg-final') appendTies(league, [{ phase: phaseNames.final, pairs: consecutivePairs(finalists) }]);
    else rankFinal(league, [...finalists, ...sortedBy(phases.promoted.filter((id) => !finalists.includes(id)), campaign)]);
  }
  if (round.leg !== 2) return league;

  const { winners, losers } = decideTies(league, round, seed, restore);
  const positions = new Map(league.standings.map(({ teamId, position }) => [teamId, position]));
  const rankedPairs = (pairs: Pair[]): Pair[] => pairs.map(([a, b]) => positions.get(a)! < positions.get(b)! ? [a, b] : [b, a]);
  switch (round.phase) {
    case phaseNames.second:
      phases.guaranteed = winners;
      appendTies(league, [{ phase: phaseNames.third, pairs: rankedPairs(crossGroups(winners)) }]);
      break;
    case phaseNames.third:
      appendTies(league, [{ phase: phaseNames.roundOf16, pairs: rankedPairs(crossGroups(winners)) }]);
      break;
    case phaseNames.roundOf16:
      appendTies(league, [{ phase: phaseNames.quarterfinals,
        pairs: seededPairs(sortedBy(winners, league.standings), [[0, 7], [3, 4], [1, 6], [2, 5]]) }]);
      break;
    case phaseNames.quarterfinals:
      phases.promoted = winners;
      appendTies(league, [
        { phase: phaseNames.semifinals, pairs: rankedPairs(consecutivePairs(winners)) },
        { phase: phaseNames.playoffs, pairs: seededPairs(sortedBy(losers, league.standings), [[0, 3], [1, 2]]) },
      ]);
      break;
    case phaseNames.semifinals:
      phases.promoted = [...phases.promoted!, ...winners.slice(2)];
      appendTies(league, [{ phase: phaseNames.final, pairs: rankedPairs(consecutivePairs(winners.slice(0, 2))) }]);
      break;
    case phaseNames.playoffs:
      phases.promoted = [...phases.promoted!, ...winners];
      if (kind === 'BR-B' && phases.version !== 1) {
        league.standings = league.standings.map((row) => ({ ...row, qualified: phases.promoted!.includes(row.teamId) }));
      }
      break;
    case phaseNames.final: {
      const leaders = [...winners, ...losers];
      if (kind === 'BR-D') {
        const semifinal = league.schedule[roundNumber - 3].matches;
        const semifinalists = phases.promoted!.slice(0, 4);
        leaders.push(...sortedBy(semifinalists.filter((id) => !leaders.includes(id)), league.standings),
          ...sortedBy(phases.promoted!.slice(4), league.standings));
        leaders.push(...sortedBy(semifinal.slice(2).map((match) => match.winnerTeamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId), league.standings));
        for (const stage of [phaseNames.quarterfinals, phaseNames.roundOf16, phaseNames.third, phaseNames.second]) {
          const eliminated = league.schedule.find((entry) => entry.phase === stage && entry.leg === 2)?.matches
            .map((match) => match.winnerTeamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId) ?? [];
          leaders.push(...sortedBy(eliminated.filter((id) => !leaders.includes(id)), league.standings));
        }
      } else {
        const campaign = phases.version === 1 ? league.standings : phaseRanking({
          ...league, schedule: league.schedule.slice(0, -2),
        }, seed);
        leaders.push(...sortedBy(phases.promoted!.filter((id) => !leaders.includes(id)), campaign));
        if (phases.version !== 1) {
          const qualified = phases.quadrangulars!.flatMap((group) => group.teamIds).filter((id) => !leaders.includes(id));
          leaders.push(...sortedBy(qualified, campaign));
        }
      }
      rankFinal(league, leaders);
      break;
    }
  }
  return league;
}
