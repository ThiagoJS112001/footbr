import { describe, expect, it } from 'vitest';
import { generateLeague } from '../src/engine/generators/league';
import { generateSchedule } from '../src/engine/league/calendar';
import { advanceRoundClock, completeRoundSession, finishRound, startRound, stepRound } from '../src/engine/league/season';
import { liveRoundScores, recordedRoundScores } from '../src/engine/career/liveRound';
import { matchSnapshot } from '../src/engine/simulation/simulateMatch';
import { simulationConfig } from '../src/engine/simulation/config';

function scheduledLeague(seed: number) {
  const league = generateLeague(seed, 6);
  return { ...league, schedule: generateSchedule(league.teams.map(({ id }) => id)) };
}

describe('relógio da rodada', () => {
  it('mantém os jogos futuros agendados, avança cada partida a partir do seu horário e confirma uma vez', () => {
    const league = scheduledLeague(42);
    const round = league.schedule[0];
    round.matches = round.matches.map((match, index) => ({ ...match, kickoffMinute: [780, 840, 960][index] }));
    const initial = startRound(league, 12);
    expect(liveRoundScores(initial).map(({ status }) => status)).toEqual(['in-progress', 'scheduled', 'scheduled']);
    expect(liveRoundScores(advanceRoundClock(initial, 855)).map(({ minute, status }) => [minute, status]))
      .toEqual([[75, 'in-progress'], [15, 'in-progress'], [0, 'scheduled']]);

    const waiting = advanceRoundClock(initial, 930);
    expect(liveRoundScores(waiting).map(({ minute, status, score }) => [minute, status, score === null]))
      .toEqual([[90, 'finished', false], [90, 'finished', false], [0, 'scheduled', true]]);
    const lastKickoff = stepRound(waiting);
    expect(lastKickoff.clock).toBe(960);
    expect(lastKickoff.games[0]).toBe(waiting.games[0]);
    expect(lastKickoff.games[2].minute).toBe(0);
    const complete = completeRoundSession(lastKickoff);
    const result = finishRound(league, complete);
    expect(result.schedule[0].matches.map(({ kickoffMinute }) => kickoffMinute)).toEqual([780, 840, 960]);
    expect(result.standings.every((row) => row.played === 1)).toBe(true);
    expect(() => finishRound(result, complete)).toThrow('Rodada inválida');
  });

  it('preserva o placar e o clube já processado sem simular o confronto novamente', () => {
    const league = scheduledLeague(20);
    const session = startRound(league, 20);
    const finished = completeRoundSession(session);
    const first = matchSnapshot(finished.games[0]);
    league.schedule[0].matches[0] = first;
    const next = startRound(league, 20);
    expect(next.games.map(({ id }) => id)).not.toContain(first.id);
    expect(liveRoundScores(next)[0]).toMatchObject({ id: first.id, status: 'finished', score: first.score });
    const result = finishRound(league, completeRoundSession(next));
    expect(result.schedule[0].matches[0]).toEqual(first);
    expect(result.teams.find(({ id }) => id === first.homeTeamId)).toBe(league.teams.find(({ id }) => id === first.homeTeamId));
  });

  it('revela os eventos reais da IA na minutagem correta e só libera pênaltis após os 90 minutos', () => {
    const league = generateLeague(42, 6);
    const picked = startRound(league, 21, {}, { ...simulationConfig, shotProbability: 1 }, league.teams[0].id);
    const result = completeRoundSession(picked);
    const game = result.games.find(({ config }) => config.compact)!;
    const match = matchSnapshot(game);
    const goal = match.events.find(({ type }) => type === 'goal')!;
    expect(goal).toBeDefined();
    const final = { ...match, kickoffMinute: 600, penalties: { home: 3, away: 4 }, winnerTeamId: match.awayTeamId };
    expect(recordedRoundScores([final], 599)[0]).toMatchObject({ status: 'scheduled', score: null, events: [] });
    expect(recordedRoundScores([final], 600 + goal.minute - 1)[0].events).not.toContain(goal);
    const scored = recordedRoundScores([final], 600 + goal.minute)[0];
    expect(scored.events).toContain(goal);
    expect(scored.score![goal.teamId === match.homeTeamId ? 'home' : 'away']).toBeGreaterThan(0);
    expect(recordedRoundScores([final], 689)[0].penalties).toBeUndefined();
    expect(recordedRoundScores([final], 690)[0]).toMatchObject({ status: 'finished', penalties: final.penalties, score: final.score });
    expect(game.commentary).toEqual([]);
  });

  it('produz os mesmos placares, lances e estatísticas no avanço ao vivo e no cálculo completo', () => {
    const league = scheduledLeague(42);
    const detailed = completeRoundSession(startRound(league, 99));
    let live = startRound(league, 99, {}, simulationConfig, league.teams[0].id);
    while (live.clock < 90) live = stepRound(live);
    const summary = (session: typeof live) => session.games.map(matchSnapshot).map(({ score, events, statistics }) => ({ score, events, statistics }));
    expect(summary(live)).toEqual(summary(detailed));
  });
});
