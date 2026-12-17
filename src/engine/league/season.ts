import type { League, LeagueStanding } from '../models/League.ts';
import type { Lineup, Match } from '../models/Match.ts';
import type { Player } from '../models/Player.ts';
import type { Team } from '../models/Team.ts';
import { createRng, randomInt } from '../generators/random.ts';
import type { Rng } from '../generators/random.ts';
import { startMatch, advanceMatch, matchSnapshot, finishMatch } from '../simulation/simulateMatch.ts';
import type { MatchSession } from '../simulation/simulateMatch.ts';
import { simulationConfig, usesPositionCompatibility } from '../simulation/config.ts';
import type { SimulationConfig } from '../simulation/config.ts';
import { generateSchedule } from './calendar.ts';
import { leagueConfig as config } from './config.ts';
import { autoPickLineup, LineupUnavailableError, validateLineup } from './lineup.ts';
import { calculateStandings } from './standings.ts';
import { closeLeagueRound, spanishPhase } from './phases.ts';
import { matchFatigue } from '../models/personality.ts';

export interface TopScorer {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  goals: number;
}

export interface SeasonResult {
  league: League;
  standings: LeagueStanding[];
  topScorers: TopScorer[];
  matches: Match[];
}

function pickOrForfeit(team: Team, simulation: SimulationConfig): Lineup | null {
  try { return autoPickLineup(team, undefined, true, simulation.personality !== false, !usesPositionCompatibility(simulation)); }
  catch (error) {
    if (error instanceof LineupUnavailableError) return null;
    throw error;
  }
}

/** Minutagem de cada jogador, incluindo saídas por lesão ou expulsão. */
export function minutesPlayed(match: Match, teamId: string): Map<string, number> {
  const lineup = match.homeTeamId === teamId ? match.homeLineup : match.awayLineup;
  const minutes = new Map<string, number>();
  if (!lineup || match.forfeitTeamIds?.length) return minutes;
  const entered = new Map(lineup.starterIds.map((id) => [id, 0]));
  const leave = (id: string, minute: number) => {
    if (!entered.has(id)) return;
    minutes.set(id, minute - entered.get(id)!);
    entered.delete(id);
  };
  for (const event of match.events) {
    if (event.teamId !== teamId) continue;
    if (event.type === 'substitution') {
      leave(event.playerOutId, event.minute);
      entered.set(event.playerInId, event.minute);
    } else if (event.type === 'injury' || (event.type === 'card' && event.card === 'red')) leave(event.playerId, event.minute);
  }
  for (const [id, start] of entered) minutes.set(id, match.extraTime ? 120 - start : simulationConfig.minutes - start);
  return minutes;
}

function updateTeam(team: Team, match: Match | undefined, rng: Rng, seed: number, days = config.daysBetweenRounds, recovery = config.fitnessRecovery): Team {
  const minutes = match ? minutesPlayed(match, team.id) : new Map<string, number>();
  const events = match?.events.filter((event) => event.teamId === team.id) ?? [];
  const byPlayer = new Map<string, typeof events>();
  for (const event of events) {
    if (event.type === 'substitution') continue;
    const list = byPlayer.get(event.playerId) ?? [];
    list.push(event);
    byPlayer.set(event.playerId, list);
  }
  return {
    ...team,
    squad: team.squad.map((player): Player => {
      let injury = player.injury ? { ...player.injury, remainingDays: player.injury.remainingDays - days } : null;
      if (injury && injury.remainingDays <= 0) injury = null;
      let yellowCards = player.discipline.yellowCards;
      // Somente uma partida do clube pode cumprir suspensão; folga não conta.
      let suspendedMatches = Math.max(0, player.discipline.suspendedMatches - (match ? 1 : 0));
      let redSuspension = suspendedMatches ? player.discipline.redSuspension : undefined;
      for (const event of byPlayer.get(player.id) ?? []) {
        if (event.type === 'injury') injury = {
          description: event.description, remainingDays: randomInt(rng, config.injuryMinDays, config.injuryMaxDays),
        };
        if (event.type === 'card' && event.card === 'yellow') {
          yellowCards++;
          if (yellowCards >= config.yellowCardsForSuspension) {
            yellowCards -= config.yellowCardsForSuspension;
            suspendedMatches = Math.max(suspendedMatches, config.suspensionMatches);
          }
        }
        if (event.type === 'card' && event.card === 'red') {
          const key = `${match!.id}:${player.id}:${event.minute}`;
          const drawSeed = Array.from(key).reduce((hash, character) => Math.imul(hash ^ character.charCodeAt(0), 16777619), seed ^ 2166136261);
          const games = randomInt(createRng(drawSeed >>> 0), 2, 5);
          suspendedMatches = Math.max(suspendedMatches, games);
          redSuspension = { games, teamId: team.id, fined: false };
        }
      }
      const fatigue = matchFatigue(player, minutes.get(player.id) ?? 0, config.fullMatchFatigue);
      return {
        ...player, injury, discipline: { yellowCards, suspendedMatches, ...(redSuspension ? { redSuspension } : {}) },
        fitness: Math.max(config.minFitness, Math.min(config.maxFitness, player.fitness - fatigue + recovery)),
      };
    }),
  };
}

export function recoverTeam(team: Team, days: number): Team {
  if (!team.squad.some((player) => player.injury || player.fitness < config.maxFitness)) return team;
  const recovery = days * config.fitnessRecovery / config.daysBetweenRounds;
  return { ...team, squad: team.squad.map((player) => {
    if (!player.injury && player.fitness === config.maxFitness) return player;
    const remaining = (player.injury?.remainingDays ?? 0) - days;
    return { ...player, fitness: Math.min(config.maxFitness, player.fitness + recovery),
      injury: player.injury && remaining > 0 ? { ...player.injury, remainingDays: remaining } : null };
  }) };
}

/** Joga a próxima rodada completa e devolve novo estado, sem alterar a entrada.
 * A seed identifica a temporada; use a mesma seed ao continuar rodadas ou saves.
 */
export interface RoundSession {
  round: number;
  seed: number;
  clock: number;
  fixtures: readonly Match[];
  kickoffs: Readonly<Record<string, number>>;
  games: MatchSession[];
  forfeits: Match[];
  firstLegMargins?: Readonly<Record<string, number>>;
}

/** Horários ausentes compartilham a primeira saída registrada ou o início da rodada. */
export function fixtureKickoffs(fixtures: readonly Match[], defaultKickoff = 0) {
  const specified = fixtures.flatMap((fixture) => fixture.kickoffMinute === undefined ? [] : [fixture.kickoffMinute]);
  const first = specified.length ? Math.min(...specified) : defaultKickoff;
  return Object.fromEntries(fixtures.map((fixture) => [fixture.id, fixture.kickoffMinute ?? first]));
}

export function startRound(league: League, seed: number, lineups: Record<string, Lineup> = {}, simulation: SimulationConfig = simulationConfig, detailedTeam?: string): RoundSession {
  createRng(seed); // Validação mesmo quando a temporada já terminou.
  const schedule = league.schedule.length ? league.schedule : generateSchedule(league.teams.map((team) => team.id));
  const roundIndex = schedule.findIndex((round) => round.matches.some((match) => match.status !== 'finished'));
  if (roundIndex < 0) throw new Error('Temporada concluída.');
  const round = schedule[roundIndex];
  if (round.matches.some((match) => match.status === 'in-progress')) throw new Error('A rodada contém uma partida em andamento.');
  const rng = createRng((seed ^ Math.imul(round.round, config.seedMultiplier)) >>> 0);
  const teams = new Map(league.teams.map((team) => [team.id, team]));
  const games: MatchSession[] = [];
  const forfeits: Match[] = [];
  for (const fixture of round.matches) {
    const matchSeed = randomInt(rng, 0, 0xffff_ffff);
    if (fixture.status === 'finished') continue;
    const home = teams.get(fixture.homeTeamId);
    const away = teams.get(fixture.awayTeamId);
    if (!home || !away) throw new Error('Partida referencia clube fora da liga.');
    const homeLineup = lineups[home.id] ?? pickOrForfeit(home, simulation);
    const awayLineup = lineups[away.id] ?? pickOrForfeit(away, simulation);
    if (lineups[home.id]) validateLineup(home, homeLineup!);
    if (lineups[away.id]) validateLineup(away, awayLineup!);
    if (!homeLineup || !awayLineup) {
      forfeits.push({
        ...fixture, status: 'finished', homeLineup, awayLineup,
        score: { home: homeLineup ? config.forfeitGoals : 0, away: awayLineup ? config.forfeitGoals : 0 },
        events: [], statistics: null,
        forfeitTeamIds: [!homeLineup ? home.id : null, !awayLineup ? away.id : null].filter((id): id is string => id !== null),
      });
      continue;
    }
    const compact = detailedTeam !== undefined && home.id !== detailedTeam && away.id !== detailedTeam;
    const game = startMatch({ ...home, lineup: homeLineup }, { ...away, lineup: awayLineup }, matchSeed, compact ? { ...simulation, compact } : simulation);
    game.id = fixture.id;
    games.push(game);
  }
  const kickoffs = fixtureKickoffs(round.matches);
  const firstLegMargins = round.leg === 2 && spanishPhase(league) ? Object.fromEntries(round.matches.flatMap((match, index) => {
    const first = league.schedule[round.round - 2].matches[index];
    return first.score && !first.forfeitTeamIds?.length ? [[match.id, first.score.away - first.score.home]] : [];
  })) : undefined;
  return { round: round.round, seed, clock: Math.min(...round.matches.filter((m) => m.status !== 'finished').map((m) => kickoffs[m.id])),
    fixtures: round.matches, kickoffs, games, forfeits, firstLegMargins };
}

export function managedRoundMatch(session: RoundSession, teamId: string | null) {
  return session.games.find(({ home, away }) => home.team.id === teamId || away.team.id === teamId);
}

export function roundEndClock(session: RoundSession): number {
  return Math.max(session.clock, ...session.games.map((game) => session.kickoffs[game.id] + game.config.minutes),
    ...session.forfeits.map((match) => session.kickoffs[match.id]));
}

export function advanceRoundClock(session: RoundSession, target: number): RoundSession {
  const clock = Math.min(roundEndClock(session), target);
  if (clock <= session.clock) return session;
  const games = session.games.map((game) => {
    const elapsed = clock - session.kickoffs[game.id];
    const played = advanceMatch(game, elapsed);
    const margin = session.firstLegMargins?.[game.id];
    if (margin === undefined || played.minute !== 90 || played.config.minutes !== 90
      || played.home.goals - played.away.goals + margin !== 0) return played;
    return advanceMatch({ ...played, config: { ...played.config, minutes: 120 } }, elapsed);
  });
  const next = { ...session, clock, games };
  return target > clock && roundEndClock(next) > clock ? advanceRoundClock(next, target) : next;
}

export function stepRound(session: RoundSession): RoundSession {
  const nextKickoff = Math.min(...[...session.games, ...session.forfeits].map((match) => session.kickoffs[match.id]).filter((minute) => minute > session.clock));
  const playing = session.games.some((game) => session.kickoffs[game.id] <= session.clock && game.minute < game.config.minutes);
  return advanceRoundClock(session, !playing && Number.isFinite(nextKickoff) ? nextKickoff : session.clock + 1);
}

export function completeRoundSession(session: RoundSession): RoundSession {
  return advanceRoundClock(session, roundEndClock(session) + (session.firstLegMargins ? 30 : 0));
}

export function finishRound(league: League, session: RoundSession, effects: { days?: number; recovery?: number; onlyParticipants?: boolean } = {}): League {
  const roundIndex = league.schedule.findIndex((round) => round.matches.some((match) => match.status !== 'finished'));
  if (roundIndex < 0 || league.schedule[roundIndex].round !== session.round) throw new Error('Rodada inválida.');
  if (session.games.some((game) => game.minute < game.config.minutes)) throw new Error('A rodada ainda está em andamento.');
  const fixtures = league.schedule[roundIndex].matches;
  const played = [...session.games.map((game): Match => game.config.minutes === 120
    ? { ...matchSnapshot(game), extraTime: true } : matchSnapshot(game)), ...session.forfeits];
  const matches = [...played, ...fixtures.filter((match) => match.status === 'finished')];
  if (matches.length !== fixtures.length || new Set(matches.map((m) => m.id)).size !== fixtures.length
    || fixtures.some((f) => !matches.some((m) => m.id === f.id && m.homeTeamId === f.homeTeamId && m.awayTeamId === f.awayTeamId && m.status === 'finished'))) throw new Error('Resultados incompatíveis com a rodada.');
  const rng = createRng((session.seed ^ Math.imul(session.round, config.seedMultiplier)) >>> 0);
  for (let i = 0; i < matches.length; i++) rng(); // As mesmas seeds consumidas ao preparar os jogos.
  const matchByTeam = new Map(played.flatMap((match) => [[match.homeTeamId, match], [match.awayTeamId, match]] as const));
  const alreadyFinished = new Set(fixtures.filter((match) => match.status === 'finished').flatMap((match) => [match.homeTeamId, match.awayTeamId]));
  const dated = league.schedule[roundIndex].day !== undefined;
  const days = effects.days ?? (dated ? 0 : undefined);
  const recovery = effects.recovery ?? (dated ? 0 : undefined);
  const next: League = {
    ...league,
    teams: league.teams.map((team) => alreadyFinished.has(team.id) || (effects.onlyParticipants || league.phases) && !matchByTeam.has(team.id) ? team
      : updateTeam(team, matchByTeam.get(team.id), rng, session.seed, days, recovery)),
    schedule: league.schedule.map((entry, index) => index === roundIndex ? { ...entry, matches: fixtures.map((f) => ({ ...f, ...matches.find((m) => m.id === f.id)! })) } : entry),
    standings: alreadyFinished.size ? [] : league.standings,
  };
  return closeLeagueRound(next, session.round, session.seed);
}

export function playRound(league: League, seed: number, lineups: Record<string, Lineup> = {}, compact = false): League {
  createRng(seed);
  const prepared = league.schedule.length ? league : { ...league, schedule: generateSchedule(league.teams.map((team) => team.id)) };
  if (prepared.schedule.every((r) => r.matches.every((m) => m.status === 'finished'))) return prepared.phases ? prepared : { ...prepared, standings: calculateStandings(prepared, seed) };
  const session = startRound(prepared, seed, lineups, simulationConfig, compact ? '' : undefined);
  if (session.firstLegMargins) return finishRound(prepared, completeRoundSession(session));
  session.games = session.games.map(finishMatch);
  return finishRound(prepared, session);
}

export function getTopScorers(league: League): TopScorer[] {
  const teams = new Map(league.teams.map((team) => [team.id, team]));
  const players = new Map(league.teams.flatMap((team) => team.squad.map((player) => [player.id, player] as const)));
  const scorers = new Map<string, TopScorer>();
  for (const match of league.schedule.flatMap((round) => round.matches)) {
    if (match.status !== 'finished') continue;
    for (const event of match.events) {
      if (event.type !== 'goal') continue;
      const team = teams.get(event.teamId);
      if (!team) continue;
      const scorer = scorers.get(event.playerId) ?? {
        playerId: event.playerId, playerName: event.playerName ?? players.get(event.playerId)?.name ?? 'Jogador transferido', teamId: team.id, teamName: team.name, goals: 0,
      };
      scorer.goals++;
      scorers.set(event.playerId, scorer);
    }
  }
  return [...scorers.values()].sort((a, b) => b.goals - a.goals || (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));
}

export function getPlayerSeasonStats(leagues: League[], playerId: string): { appearances: number; minutes: number; goals: number } {
  const stats = { appearances: 0, minutes: 0, goals: 0 };
  for (const match of leagues.flatMap((l) => l.schedule.flatMap((r) => r.matches))) {
    if (match.status !== 'finished') continue;
    for (const teamId of [match.homeTeamId, match.awayTeamId]) {
      const minutes = minutesPlayed(match, teamId);
      if (minutes.has(playerId)) { stats.appearances++; stats.minutes += minutes.get(playerId)!; }
    }
    stats.goals += match.events.filter((e) => e.type === 'goal' && e.playerId === playerId).length;
  }
  return stats;
}

export function simulateSeason(league: League, seed: number): SeasonResult {
  let current = playRound(league, seed);
  while (current.schedule.some((round) => round.matches.some((match) => match.status !== 'finished'))) {
    current = playRound(current, seed);
  }
  return { league: current, standings: current.standings, topScorers: getTopScorers(current), matches: current.schedule.flatMap((round) => round.matches) };
}
