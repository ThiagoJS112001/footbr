import { describe, expect, it } from 'vitest';
import { createSystems } from '../src/engine/career/bootstrap';
import { createCareer } from '../src/engine/career/career';
import { marketRadar } from '../src/engine/career/marketRadar';
import { spendingRoom } from '../src/engine/career/market';
import { ownTeam, replaceTeams } from '../src/engine/career/world';
import { careerConfig } from '../src/engine/career/config';

function setup() {
  let career = createCareer(45);
  career = { ...career, selectedTeamId: career.league.teams[0].id };
  career = { ...career, systems: createSystems(career) };
  const club = ownTeam(career);
  const lateral = club.squad.find((player) => player.primaryPosition === 'LB')!;
  const squad = club.squad.flatMap((player) => player.primaryPosition !== 'LB' ? [player] : player.id === lateral.id ? [{ ...player,
    contract: { ...player.contract!, yearsRemaining: 1 }, injury: { description: 'Lesão de teste', remainingDays: 30 },
  }] : []);
  const repairedClub = { ...club, squad, budget: club.payroll * 2 + 800_000 };
  const free = { ...lateral, id: 'radar-free', currentTeamId: null, contract: null, marketValue: 100_000, overall: 76, potential: 82,
    age: 21, fitness: 100, injury: null, discipline: { yellowCards: 0, suspendedMatches: 0 } };
  return { ...replaceTeams(career, [repairedClub]), freeAgents: [free, { ...free, id: 'radar-expensive', marketValue: 100_000_000 }] };
}

describe('Radar de Mercado', () => {
  it('detecta uma posição sem cobertura e recomenda reforço real dentro da reserva salarial', () => {
    const career = setup();
    const radar = marketRadar(career);
    expect(radar.needs[0]).toMatchObject({ position: 'LB', count: 1, available: 0, expiring: 1 });
    expect(radar.recommendations.map((row) => row.player.id)).toContain('radar-free');
    expect(radar.recommendations.map((row) => row.player.id)).not.toContain('radar-expensive');
    for (const recommendation of radar.recommendations) {
      expect(recommendation.fee + recommendation.salary * careerConfig.salaryReserveMonths).toBeLessThanOrEqual(spendingRoom(ownTeam(career)));
    }
    expect(marketRadar(career)).toEqual(radar);
  });

  it('preserva o diagnóstico e retira os candidatos quando a verba disponível acaba', () => {
    const career = setup();
    const broke = replaceTeams(career, [{ ...ownTeam(career), budget: 0 }]);
    expect(marketRadar(broke)).toMatchObject({ needs: marketRadar(career).needs, recommendations: [], free: [] });
  });
});
