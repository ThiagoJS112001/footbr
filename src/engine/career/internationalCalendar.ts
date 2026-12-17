import type { LeagueRound, Match } from '../models';
import { playRound } from '../league';
import { recoverTeam } from '../league/season';
import { seasonSeed, settleLeagueRound, settleLocalWeek, transferRound } from './career';
import type { Career } from './career';
import { allCups, cupDay, pendingCupRound, resolveBackgroundCup } from './cup';
import { allWorldLeagues, arrangeDivisions, replaceTeams, worldLeagues, worldTeams } from './world';
import { coachSuspended, progressCoach } from './coach';
import { processAiMarket } from './market';
import { processAiYouth } from './youthMarket';
import { captureAwardsContext } from './awards';
import { seasonDays } from './leagueCatalog';

const pending = (round: LeagueRound) => round.matches.some((match) => match.status !== 'finished');
const involves = (matches: Match[], teamId: string | null) => matches.some((match) => match.homeTeamId === teamId || match.awayTeamId === teamId);

export function nextCalendarDate(career: Career) {
  const leagues = worldLeagues(career).flatMap((league) => {
    const round = league.schedule.find(pending);
    return round ? [{ league, round }] : [];
  });
  const cups = allCups(career).flatMap((cup) => {
    const round = pendingCupRound(career, cup);
    return round ? [{ cup, round }] : [];
  });
  const day = Math.min(...leagues.map(({ round }) => round.day!), ...cups.map(({ cup, round }) => cupDay(cup, round)));
  return { day, leagues: leagues.filter(({ round }) => round.day === day), cups: cups.filter(({ cup, round }) => cupDay(cup, round) === day) };
}

export function nextManagedDate(career: Career) {
  const league = career.league.schedule.find((round) => pending(round)
    && (!career.settings?.pyramidVersion || involves(round.matches, career.selectedTeamId)));
  const cup = allCups(career).flatMap((cup) => {
    const round = pendingCupRound(career, cup);
    return round && involves(round.matches, career.selectedTeamId) ? [{ cup, round, day: cupDay(cup, round) }] : [];
  }).sort((a, b) => a.day - b.day)[0];
  return cup && cup.day < (league?.day ?? Infinity) ? cup : league ? { round: league, cup: undefined, day: league.day! } : undefined;
}

export function advanceCalendar(career: Career, limit = seasonDays - 1, includeManaged = false): Career {
  if (!career.settings) return career;
  const startsEmployed = career.systems.board.status === 'active' && !coachSuspended(career);
  let next = captureAwardsContext(career);
  while (true) {
    const date = nextCalendarDate(next);
    if (!Number.isFinite(date.day) && !next.settings!.pyramidVersion) return next;
    const week = (Math.floor(next.settings!.day / 7) + 1) * 7;
    const day = Math.min(date.day, week, limit);
    const before = next;
    next = { ...next, settings: { ...next.settings!, day } };
    const elapsed = day - before.settings!.day;
    if (elapsed > 0) {
      const recovered = worldTeams(next).flatMap((club) => {
        const updated = recoverTeam(club, elapsed);
        return updated === club ? [] : [updated];
      });
      if (recovered.length) next = replaceTeams(next, recovered);
    }
    const controllable = !includeManaged && next.systems.board.status === 'active' && !coachSuspended(next);
    if (date.day === day) {
      const current = new Map(allWorldLeagues(next).map((league) => [league.id, league]));
      const controlled = ({ league, round }: (typeof date.leagues)[number]) => controllable && league.id === next.league.id
        && (!next.settings!.pyramidVersion || involves(round.matches, next.selectedTeamId));
      const simulated = new Map(date.leagues.filter((event) => !controlled(event))
        .map(({ league, round }) => [league.id, { league: playRound(current.get(league.id)!, seasonSeed(next), {}, true), round: round.round }]));
      const leagues = [...current.values()].map((league) => simulated.get(league.id)?.league ?? league);
      next = { ...next, ...arrangeDivisions(leagues, leagues[0]) };
      for (const result of simulated.values()) next = settleLeagueRound(next, result.league, result.round);
      next = resolveBackgroundCup(next, !controllable);
    }
    if (next.settings!.day !== before.settings!.day || next.league !== before.league) next = progressCoach(before, next);
    const round = transferRound(next, 0);
    if (round > next.systems.marketRound) {
      if (next.settings!.pyramidVersion && day === week) next = settleLocalWeek(next, round - 1);
      next = processAiYouth(processAiMarket(next, round), round);
    }
    if (!includeManaged && startsEmployed && (next.systems.board.status === 'dismissed' || coachSuspended(next))) return next;
    if (day === limit || controllable && date.day === day && (date.leagues.some(({ league, round }) => league.id === next.league.id
      && (!next.settings!.pyramidVersion || involves(round.matches, next.selectedTeamId)))
      || date.cups.some(({ round }) => involves(round.matches, next.selectedTeamId)))) return next;
  }
}
