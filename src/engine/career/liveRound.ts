import type { Match, MatchEvent } from '../models';
import { fixtureKickoffs } from '../league/season';
import type { RoundSession } from '../league/season';
import { simulationConfig } from '../simulation/config';
import type { Career } from './career';
import { allCups, cupDay } from './cup';
import { worldLeagues } from './world';

export interface RoundScore extends Pick<Match, 'id' | 'homeTeamId' | 'awayTeamId' | 'kickoffMinute' | 'status' | 'score' | 'events' | 'penalties' | 'extraTime' | 'forfeitTeamIds' | 'winnerTeamId'> {
  minute: number;
  kickoff: number;
}

const scheduled = (match: Match, kickoff: number): RoundScore => ({
  id: match.id, homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId, kickoffMinute: match.kickoffMinute, kickoff,
  minute: 0, status: 'scheduled', score: null, events: [],
});

/** Uses the incremental state directly so rendering a scoreboard never clones full match snapshots. */
export function liveRoundScores(session: RoundSession): RoundScore[] {
  const games = new Map(session.games.map((game) => [game.id, game]));
  const forfeits = new Map(session.forfeits.map((match) => [match.id, match]));
  return session.fixtures.map((fixture) => {
    const kickoff = session.kickoffs[fixture.id];
    if (fixture.status === 'finished') return { ...fixture, kickoff, minute: fixture.extraTime ? 120 : simulationConfig.minutes };
    if (session.clock < kickoff) return scheduled(fixture, kickoff);
    const game = games.get(fixture.id);
    if (!game) return { ...forfeits.get(fixture.id)!, kickoff, minute: 0 };
    return { ...scheduled(fixture, kickoff), minute: game.minute, status: game.minute >= game.config.minutes ? 'finished' : 'in-progress',
      score: { home: game.home.goals, away: game.away.goals }, events: game.events, extraTime: game.config.minutes === 120 ? true : undefined };
  });
}

/** Background competitions complete through the calendar. Only expose information available at the round clock. */
export function recordedRoundScores(matches: readonly Match[], clock = Infinity, defaultKickoff = 0): RoundScore[] {
  const kickoffs = fixtureKickoffs(matches, defaultKickoff);
  return matches.map((match) => {
    const kickoff = kickoffs[match.id];
    if (match.status === 'scheduled' || clock < kickoff) return scheduled(match, kickoff);
    const duration = match.extraTime ? 120 : simulationConfig.minutes;
    const minute = Math.min(clock - kickoff, duration);
    if (match.forfeitTeamIds?.length || minute >= duration) return { ...match, kickoff, minute };
    const events = match.events.filter((event) => event.minute <= minute);
    const score = { home: 0, away: 0 };
    for (const event of events) if (event.type === 'goal') score[event.teamId === match.homeTeamId ? 'home' : 'away']++;
    return { ...scheduled(match, kickoff), minute, status: 'in-progress', score, events };
  });
}

export function simultaneousCompetitions(career: Career, day: number | undefined, mainId: string) {
  if (!career.settings || day === undefined) return [];
  const leagues = worldLeagues(career).flatMap((league) => {
    if (league.id === mainId) return [];
    const round = league.schedule.find((stage) => stage.day === day && stage.matches.every((match) => match.status === 'finished'));
    return round ? [{ id: league.id, name: league.name, stage: `Rodada ${round.round}`, matches: round.matches }] : [];
  });
  const cups = allCups(career).flatMap((cup) => {
    if (cup.id === mainId) return [];
    const round = cup.rounds.find((stage) => cupDay(cup, stage) === day && stage.matches.every((match) => match.status === 'finished'));
    return round ? [{ id: cup.id, name: cup.name, stage: round.name, matches: round.matches }] : [];
  });
  return [...leagues, ...cups];
}

export const notableRoundEvent = (event: MatchEvent) => event.type === 'goal' || event.type === 'injury' || event.type === 'card' && event.card === 'red';
