import type { LeagueRound, Match } from '../models';
import { playRound } from '../league';
import { recoverTeam } from '../league/season';
import { evolveClubSeasons, leagueSeed, settleLeagueRound, settleLocalWeek, transferRound } from './career';
import type { Career } from './career';
import { allCups, cupDay, pendingCupRound, resolveBackgroundCup } from './cup';
import { allWorldLeagues, arrangeDivisions, replaceTeams, worldLeagues, worldTeams } from './world';
import { coachSeasonEnd, coachSuspended, progressCoach } from './coach';
import { processAiMarket } from './market';
import { processAiYouth } from './youthMarket';
import { captureAwardsContext, retainedPrestige } from './awards';
import { careerSeasonEnd, isSpanishLeague, spanishReserveId, spanishSeasonOffset, spanishStartDate } from './leagueCatalog';
import { renewSpanishLeagues } from './international';
import { prepareSpanishEligibility } from './spain';
import { spanishPhase } from '../league/phases';
import { archiveSeason } from './history';
import { createBoard } from './board';
import { createRng } from '../generators/random';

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
    && (!career.settings?.pyramidVersion && !career.settings?.spainYear || involves(round.matches, career.selectedTeamId)));
  const cup = allCups(career).flatMap((cup) => {
    const round = pendingCupRound(career, cup);
    return round && involves(round.matches, career.selectedTeamId) ? [{ cup, round, day: cupDay(cup, round) }] : [];
  }).sort((a, b) => a.day - b.day)[0];
  return cup && cup.day < (league?.day ?? Infinity) ? cup : league ? { round: league, cup: undefined, day: league.day! } : undefined;
}

export function advanceCalendar(career: Career, limit = career.settings ? careerSeasonEnd(career.settings, career.season) : Infinity, includeManaged = false): Career {
  if (!career.settings) return career;
  limit = Math.min(limit, careerSeasonEnd(career.settings, career.season));
  const startsEmployed = career.systems.board.status === 'active' && !coachSuspended(career);
  let next = captureAwardsContext(career);
  while (true) {
    const date = nextCalendarDate(next);
    const settings = next.settings!;
    if (!Number.isFinite(date.day) && !settings.pyramidVersion && !settings.spainYear) return next;
    const spanishRollover = settings.spainYear && settings.startDate !== spanishStartDate
      ? spanishSeasonOffset(settings, next.season, settings.spainYear + 1) : Infinity;
    const week = (Math.floor(next.settings!.day / 7) + 1) * 7;
    const day = Math.min(date.day, week, limit, spanishRollover);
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
    if (day === spanishRollover) next = rollSpanishSeason(next);
    const controllable = !includeManaged && next.systems.board.status === 'active' && !coachSuspended(next);
    if (date.day === day) {
      const current = new Map(allWorldLeagues(next).map((league) => [league.id, league]));
      const controlled = ({ league, round }: (typeof date.leagues)[number]) => controllable && league.id === next.league.id
        && (!settings.pyramidVersion && !settings.spainYear || involves(round.matches, next.selectedTeamId));
      for (const { league, round } of date.leagues) if (spanishPhase(league)?.groupRounds === round.round) {
        current.set(league.id, prepareSpanishEligibility(current.get(league.id)!, [...current.values()]));
      }
      const simulated = new Map(date.leagues.filter((event) => !controlled(event))
        .map(({ league, round }) => [league.id, { league: playRound(current.get(league.id)!, leagueSeed(next, league), {}, true), round: round.round }]));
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
      && (!settings.pyramidVersion && !settings.spainYear || involves(round.matches, next.selectedTeamId)))
      || date.cups.some(({ round }) => involves(round.matches, next.selectedTeamId)))) return next;
  }
}

function rollSpanishSeason(career: Career): Career {
  const year = career.settings!.spainYear! + 1;
  const archived = archiveSeason(career, 'spain');
  const top = worldLeagues(archived).find(({ id }) => id === 'ESP-1')!;
  const { updated, released, news } = evolveClubSeasons(archived, worldTeams(archived), createRng(leagueSeed(archived, top)),
    retainedPrestige(archived), archived.systems.board.status === 'dismissed', 'spain');
  const spanish = renewSpanishLeagues(archived, updated, year, career.season);
  const isSpanish = (league: Career['league']) => isSpanishLeague(league.id) || league.id === spanishReserveId;
  const leagues = [...allWorldLeagues(archived).filter((league) => !isSpanish(league)), ...spanish];
  const own = leagues.find(({ teams }) => teams.some(({ id }) => id === archived.selectedTeamId))
    ?? leagues.find(({ id }) => id === archived.league.id)!;
  const changed = isSpanish(archived.league);
  const club = own.teams.find(({ id }) => id === archived.selectedTeamId);
  const board = changed && club && archived.systems.board.status === 'active' ? createBoard(club, own) : archived.systems.board;
  if (changed && own.id === spanishReserveId && archived.league.id !== spanishReserveId) {
    news.unshift('O clube caiu para as divisões espanholas não jogáveis e pode voltar à Primera Federación em outra edição.');
  }
  const next = { ...archived, ...arrangeDivisions(leagues, own), settings: { ...archived.settings!, spainYear: year },
    lineup: changed ? null : archived.lineup,
    freeAgents: [...archived.freeAgents, ...released], news: [...news, ...archived.news].slice(0, 20),
    systems: { ...archived.systems, board, lastSummary: changed ? null : archived.systems.lastSummary,
      offers: archived.systems.offers.map((offer) => released.some(({ id }) => id === offer.playerId) && offer.status === 'pending'
        ? { ...offer, status: 'expired' as const } : offer) } };
  return changed ? coachSeasonEnd(archived, next) : next;
}
