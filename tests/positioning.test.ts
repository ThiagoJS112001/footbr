import { describe, expect, it } from 'vitest';
import type { Lineup, PlayerPosition } from '../src/engine/models';
import { positionFit } from '../src/engine/models/positionCompatibility';
import { generateTeam } from '../src/engine/generators/team';
import { autoPickLineup, formationSlots, formations, validateLineup } from '../src/engine/league/lineup';
import { changeMatchFormation, finishMatch, matchSnapshot, moveMatchPlayer, simulateMatch, startMatch, stepMatch, substitutePlayer } from '../src/engine/simulation/simulateMatch';
import type { MatchTeam } from '../src/engine/simulation/simulateMatch';
import { simulationConfig } from '../src/engine/simulation/config';

const neutralConfig = { ...simulationConfig, redProbability: 0, yellowProbability: 0, injuryProbability: 0, homeAdvantage: 0 };

function team(id: string, formation: Lineup['tactic']['formation'] = '4-3-3'): MatchTeam {
  const base = generateTeam(53);
  base.id = id;
  base.defaultTactic.formation = formation;
  base.squad = base.squad.map((player, index) => ({
    ...player,
    id: id + '-' + index, currentTeamId: id, overall: 80, fitness: 100, morale: 70, secondaryPosition: null,
    trait: 'versatile', attributes: { attack: 80, defense: 80, midfield: 80, goalkeeping: 80, speed: 80, finishing: 80, passing: 80, stamina: 80 },
  }));
  return { ...base, lineup: autoPickLineup(base) };
}

function place(base: MatchTeam, natural: PlayerPosition, destination: PlayerPosition): MatchTeam {
  const index = formationSlots(base.lineup.tactic.formation).indexOf(destination);
  const removed = base.lineup.starterIds[index];
  const entrant = base.squad.find((p) => p.primaryPosition === natural && !base.lineup.starterIds.includes(p.id))!;
  expect(entrant).toBeDefined();
  const lineup = {
    ...base.lineup,
    starterIds: base.lineup.starterIds.map((id) => id === removed ? entrant.id : id),
    substituteIds: base.lineup.substituteIds.filter((id) => id !== entrant.id),
    positions: Object.fromEntries(Object.entries(base.lineup.positions!).filter(([id]) => id !== removed).concat([[entrant.id, destination]])),
  };
  validateLineup(base, lineup);
  return { ...base, lineup };
}

describe('compatibilidade posicional', () => {
  it.each([
    ['RB', 'RW', 91], ['RW', 'RB', 55], ['DM', 'CB', 93], ['CB', 'DM', 92],
    ['CB', 'CM', 78], ['CB', 'AM', 55], ['CM', 'AM', 91], ['ST', 'GK', 7],
  ] as const)('aplica %s → %s com %i%%', (primaryPosition, destination, percentage) => {
    const player = { primaryPosition, overall: 80 };
    expect(positionFit(player, destination)).toEqual({ compatibility: percentage, effective: 80 * percentage / 100,
      status: percentage < 70 ? 'risky' : 'adapted' });
    expect(positionFit(player, primaryPosition)).toEqual({ compatibility: 100, effective: 80, status: 'natural' });
  });

  it.each(formations)('aceita qualquer jogador nas 11 funções da formação %s', (formation) => {
    const home = team('home', formation);
    const away = team('away');
    const original = structuredClone(home.squad);
    home.lineup.starterIds = [...home.lineup.starterIds.slice(1), home.lineup.starterIds[0]];
    home.lineup.positions = Object.fromEntries(formationSlots(formation).map((role, index) => [home.lineup.starterIds[index], role]));
    validateLineup(home, home.lineup);
    const result = simulateMatch(home, away, 29, neutralConfig);
    expect(result.homeLineup).toEqual(home.lineup);
    expect(home.squad).toEqual(original);
  });

  it('prefere candidatos compatíveis e escolhe um goleiro de emergência quando necessário', () => {
    const home = team('home');
    const noKeeper = { ...home, squad: home.squad.filter((player) => player.primaryPosition !== 'GK') };
    const lineup = autoPickLineup(noKeeper);
    expect(lineup.positions?.[lineup.starterIds[0]]).toBe('GK');
    expect(noKeeper.squad.find((p) => p.id === lineup.starterIds[0])?.primaryPosition).toBe('CB');
    expect(home.squad.find((p) => p.id === autoPickLineup(home).starterIds[0])?.primaryPosition).toBe('GK');
    const noRightBack = { ...home, squad: home.squad.filter((player) => player.primaryPosition !== 'RB')
      .map((player) => player.primaryPosition === 'RW' ? { ...player, overall: 99 } : player) };
    const replacement = autoPickLineup(noRightBack);
    const rightBack = noRightBack.squad.find((p) => replacement.positions?.[p.id] === 'RB')!;
    expect(positionFit(rightBack, 'RB').compatibility).toBeGreaterThanOrEqual(70);
  });
});

describe('improvisação no motor', () => {
  it('restaura a contribuição ao desfazer uma troca, sem penalidade acumulada', () => {
    const home = team('home');
    const session = startMatch(home, team('away'), 20, neutralConfig);
    const striker = session.home.active.find((p) => p.primaryPosition === 'ST')!;
    const strikerSlot = session.home.slotIds.indexOf(striker.id);
    const changed = moveMatchPlayer(session, home.id, striker.id, 0);
    expect(changed.home.naturalPositions[striker.id]).toBe('ST');
    expect(changed.home.active.find((p) => p.id === striker.id)).toMatchObject({ overall: 80, primaryPosition: 'GK' });
    const restored = moveMatchPlayer(changed, home.id, striker.id, strikerSlot);
    expect(restored.home.active).toEqual(session.home.active);
    expect(restored.home.substitutions).toBe(0);
    expect(matchSnapshot(finishMatch(restored))).toEqual(matchSnapshot(finishMatch(session)));
  });

  it('permite substituição de qualquer posição, troca de formação e reorganização após uma lesão com o limite esgotado', () => {
    const home = team('home');
    let session = startMatch(home, team('away'), 1, { ...neutralConfig, injuryProbability: 1, maxSubstitutions: 1 });
    const goalkeeper = session.home.slotIds[0]!;
    const outfielder = session.home.bench.find((p) => p.primaryPosition === 'CM')!;
    session = substitutePlayer(session, home.id, goalkeeper, outfielder.id);
    expect(session.home.slotIds[0]).toBe(outfielder.id);
    expect(session.home.active.find((p) => p.id === outfielder.id)?.primaryPosition).toBe('GK');
    expect(() => substitutePlayer(session, home.id, outfielder.id, session.home.bench[0].id)).toThrow(/Limite/);
    session = stepMatch(session);
    expect(session.home.active).toHaveLength(10);
    const striker = session.home.active.find((p) => session.home.naturalPositions[p.id] === 'ST')!;
    session = moveMatchPlayer(session, home.id, striker.id, 0);
    expect(session.home.slotIds[0]).toBe(striker.id);
    expect(session.home.substitutions).toBe(1);
    const active = new Set(session.home.active.map((p) => p.id));
    for (const formation of formations) {
      session = changeMatchFormation(session, home.id, formation);
      expect(new Set(session.home.slotIds.filter(Boolean))).toEqual(active);
      expect(session.home.active).toHaveLength(10);
      expect(session.home.slotIds[0]).toBe(striker.id);
    }
  });

  it('deixa a IA repor o goleiro lesionado com um especialista ou cobrir o gol sem consumir outra substituição', () => {
    const home = team('home');
    const away = team('away');
    const config = { ...neutralConfig, injuryProbability: 1 };
    const keeper = home.lineup.starterIds[0];
    const seed = Array.from({ length: 100 }, (_, i) => i).find((i) => stepMatch(startMatch(home, away, i, config)).events
      .some((event) => event.type === 'injury' && event.playerId === keeper))!;
    expect(seed).toBeDefined();
    const replacement = stepMatch(startMatch(home, away, seed, config));
    expect(replacement.home.naturalPositions[replacement.home.slotIds[0]!]).toBe('GK');
    const noChanges = stepMatch(startMatch(home, away, seed, { ...config, maxSubstitutions: 0 }));
    expect(noChanges.home.slotIds[0]).not.toBe(keeper);
    expect(noChanges.home.active).toHaveLength(10);
    expect(noChanges.home.substitutions).toBe(0);
  });

  it('muda o desempenho coletivo em cenários comparáveis e mantém resultados variáveis', () => {
    const home = team('home');
    const away = team('away');
    const own = (variant: MatchTeam) => Array.from({ length: 320 }, (_, seed) => {
      const homeFirst = seed % 2 === 0;
      const result = simulateMatch(homeFirst ? variant : away, homeFirst ? away : variant, seed, neutralConfig);
      return { result, for: homeFirst ? result.score.home : result.score.away, against: homeFirst ? result.score.away : result.score.home,
        attack: homeFirst ? result.statistics.home : result.statistics.away, defense: homeFirst ? result.statistics.away : result.statistics.home };
    });
    const baseline = own(home);
    const winger = own(place(home, 'RB', 'RW'));
    const fallbackDefender = own(place(home, 'DM', 'CB'));
    const wrongDefender = own(place(home, 'RW', 'RB'));
    const playmaker = own(place(home, 'CB', 'AM'));
    const keeper = own(place(home, 'ST', 'GK'));
    const several = own(place(place(place(home, 'ST', 'GK'), 'CB', 'AM'), 'RW', 'RB'));
    const average = (results: typeof baseline, value: (row: typeof baseline[number]) => number) =>
      results.reduce((total, row) => total + value(row), 0) / results.length;
    const xgFor = (results: typeof baseline) => average(results, (row) => row.attack.xG);
    const xgAgainst = (results: typeof baseline) => average(results, (row) => row.defense.xG);
    expect(xgFor(winger)).toBeLessThan(xgFor(baseline));
    expect(xgFor(winger)).toBeGreaterThan(xgFor(baseline) * .86);
    expect(xgAgainst(fallbackDefender)).toBeLessThan(xgAgainst(baseline) * 1.16);
    expect(xgAgainst(wrongDefender)).toBeGreaterThan(xgAgainst(fallbackDefender) * 1.04);
    expect(average(playmaker, (row) => row.attack.possession)).toBeLessThan(average(baseline, (row) => row.attack.possession) - 1);
    expect(average(keeper, (row) => row.against)).toBeGreaterThan(average(baseline, (row) => row.against) * 1.8);
    expect(xgAgainst(several)).toBeGreaterThan(xgAgainst(keeper));
    expect(keeper.some((row) => row.for > row.against)).toBe(true);
    const scores = new Set(keeper.map((row) => `${row.for}:${row.against}`));
    expect(scores.size).toBeGreaterThan(12);
    expect(keeper[0].result.goalkeeping).toContainEqual({ playerId: keeper[0].result.homeLineup.starterIds[0], minutes: 90, conceded: keeper[0].against });
  }, 30000);
});
