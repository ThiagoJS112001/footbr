import { describe, expect, it } from 'vitest';
import { createCareer, seasonSeed } from '../src/engine/career/career';
import type { Career } from '../src/engine/career/career';
import { availableJobs, takeJob } from '../src/engine/career/board';
import { createSystems } from '../src/engine/career/bootstrap';
import { careerWeek, coachBetFixtures, coachBetPayout, coachOf, coachSalaryExpense, dismissCoach, progressCoach, respondBet, setCoach } from '../src/engine/career/coach';
import { createInternationalCareer } from '../src/engine/career/international';
import { advanceCalendar } from '../src/engine/career/internationalCalendar';
import { financeForecast, simulateCareerEvent } from '../src/engine/career/progression';
import { arrangeDivisions, ownTeam, worldLeagues } from '../src/engine/career/world';
import { playRound } from '../src/engine/league';
import { decodeSave, encodeSave } from '../src/engine/save/save';

function managed(career = createCareer(42)): Career {
  const selected = { ...career, selectedTeamId: career.league.teams[0].id };
  return { ...selected, systems: createSystems(selected) };
}

const save = (career: Career) => encodeSave({ career, progress: null, lastRound: null });
const reload = (career: Career) => decodeSave(save(career)).career;
function leagueRound(career: Career): Career {
  const leagues = worldLeagues(career).map((league) => playRound(league, seasonSeed(career)));
  return { ...career, ...arrangeDivisions(leagues, leagues[0]) };
}

describe('extrato e pagamentos do treinador', () => {
  it('debita o primeiro salário de uma carreira sem perfil e registra o mesmo pagamento nos dois extratos', () => {
    const legacy = reload(managed());
    const before = coachOf(legacy);
    const played = leagueRound(legacy);
    const paid = progressCoach(legacy, played);
    const debit = paid.finances.at(-1)!;
    const receipt = coachOf(paid).finances.at(-1)!;
    expect(debit).toMatchObject({ description: coachSalaryExpense, amount: -before.salary, teamId: legacy.selectedTeamId, coachPaymentId: receipt.id });
    expect(receipt).toMatchObject({ kind: 'salary', amount: before.salary, teamId: legacy.selectedTeamId, balance: before.cash + before.salary });
    expect(ownTeam(paid).budget).toBe(ownTeam(played).budget - before.salary);
    expect(coachOf(paid).cash).toBe(receipt.balance);
    expect(progressCoach(legacy, paid).finances).toEqual(paid.finances);
    expect(coachOf(progressCoach(paid, paid)).finances).toEqual(coachOf(paid).finances);
  });

  it('persiste o extrato e rejeita uma movimentação salarial que perdeu sua contrapartida', () => {
    const career = managed();
    const paid = simulateCareerEvent(career, null).career;
    const restored = reload(paid);
    const coach = coachOf(paid);
    expect(coachOf(restored).finances).toEqual(coach.finances);
    expect(coach.finances.filter((entry) => entry.kind === 'salary')).toHaveLength(1);
    expect(() => reload({ ...paid, finances: paid.finances.filter((entry) => !entry.coachPaymentId) })).toThrow('Extrato do treinador');
  });

  it('carrega patrimônio e histórico de saves sem extrato, com um saldo inicial verificável', () => {
    const career = managed();
    const { finances: _finances, ...oldCoach } = coachOf(career);
    const fixture = coachBetFixtures(career)[0];
    const oldBet = coachOf(respondBet(career, fixture.match.id, 'home', 150)).bets[0];
    const { competition: _competition, ...bet } = oldBet;
    const old = { ...oldCoach, cash: 28_375, bets: [bet], incidents: [{ week: 0, kind: 'report' as const, text: 'Denúncia anterior.' }] };
    const restored = reload(setCoach(career, old));
    expect(restored.systems.coach).toMatchObject(old);
    expect(coachOf(restored).finances).toEqual([{
      id: 'opening', kind: 'opening', description: 'Saldo anterior', season: 1, week: 0, amount: 28_375, balance: 28_375,
    }]);
    expect(coachOf(reload(restored))).toEqual(coachOf(restored));
  });

  it('inclui a comissão na previsão inicial e na média histórica uma única vez, com reserva separada da folha', () => {
    const career = managed();
    const paid = simulateCareerEvent(career, null).career;
    for (const snapshot of [career, paid]) {
      const coach = coachOf(snapshot);
      const zero = financeForecast(setCoach(snapshot, { ...coach, salary: 0 }));
      const forecast = financeForecast(snapshot);
      expect(forecast.coachWeekly).toBe(coach.salary);
      expect(forecast.weekly).toBe(zero.weekly - coach.salary);
      expect(forecast.fourWeeks).toBe(zero.fourWeeks - coach.salary * 4);
      expect(forecast.salaryReserve).toBe(ownTeam(snapshot).payroll * 2 + coach.salary * 8);
    }
  });

  it('paga com vínculo suspenso, pausa durante o desemprego e registra o novo empregador após a troca', () => {
    const career = managed();
    const profile = coachOf(career);
    const suspended = setCoach(career, { ...profile, suspendedUntil: 2 });
    const paid = progressCoach(suspended, leagueRound(suspended));
    expect(coachOf(paid).finances.at(-1)).toMatchObject({ kind: 'salary', teamId: career.selectedTeamId });
    const unemployed = dismissCoach(paid, 'performance');
    const passed = progressCoach(unemployed, leagueRound(unemployed));
    expect(coachOf(passed).cash).toBe(coachOf(unemployed).cash);
    expect(coachOf(passed).finances).toEqual(coachOf(unemployed).finances);
    const job = availableJobs(passed)[0];
    const hired = takeJob(passed, job.id);
    const next = progressCoach(hired, leagueRound(hired));
    expect(coachOf(next).finances.filter((entry) => entry.kind === 'salary').map((entry) => entry.teamId))
      .toEqual([career.selectedTeamId, job.id]);
    expect(coachOf(next).stints.at(-1)?.contract?.weeklySalary).toBe(coachOf(hired).salary);
  });

  it('inicia o pagamento do novo clube na data da contratação após um intervalo sem emprego', () => {
    const initial = managed(createInternationalCareer(42, ['GER-1']));
    const fired = dismissCoach(setCoach(initial, coachOf(initial)), 'performance');
    const offseason = { ...fired, season: 2, systems: { ...fired.systems, coach: { ...coachOf(fired), lastWeek: 46 } } };
    const hired = takeJob(offseason, availableJobs(offseason)[0].id);
    const paid = advanceCalendar(hired, 7);
    expect(coachOf(paid).finances.at(-1)).toMatchObject({ kind: 'salary', amount: coachOf(hired).salary, teamId: hired.selectedTeamId });
  });
});

describe('identidade e liquidação das apostas', () => {
  it('impede oferecer a mesma partida após avançar semana sem jogar no calendário internacional', () => {
    const initial = reload(managed(createInternationalCareer(42, ['GER-1'])));
    const fixture = coachBetFixtures(initial)[0];
    const bet = respondBet(initial, fixture.match.id, 'home', 500);
    const advanced = reload(advanceCalendar(bet, 7));
    expect(careerWeek(advanced)).toBe(1);
    expect(advanced.league.schedule[0].matches.some((match) => match.id === fixture.match.id && match.status === 'scheduled')).toBe(true);
    expect(coachBetFixtures(advanced).map((item) => item.match.id)).not.toContain(fixture.match.id);
    expect(() => respondBet(advanced, fixture.match.id, 'away', 500)).toThrow('Abordagem indisponível');
    const coach = coachOf(advanced);
    expect(coach.bets).toEqual(coachOf(bet).bets);
    expect(coach.finances.filter((entry) => entry.kind === 'bet-stake')).toHaveLength(1);
    expect(coach.finances.filter((entry) => entry.kind === 'salary')).toHaveLength(1);
    expect(() => reload(setCoach(advanced, { ...coach, bets: [...coach.bets, coach.bets[0]] }))).toThrow('Histórico do treinador');
  });

  it('registra o débito, paga o acerto uma vez e liquida o erro sem gerar um segundo débito', () => {
    const career = managed();
    const fixture = coachBetFixtures(career)[0];
    const played = leagueRound(career);
    const { score } = played.league.schedule[0].matches.find((match) => match.id === fixture.match.id)!;
    const hit = score!.home > score!.away ? 'home' : score!.home < score!.away ? 'away' : 'draw';
    const miss = hit === 'home' ? 'away' : 'home';
    for (const pick of [hit, miss] as const) {
      const registered = respondBet(career, fixture.match.id, pick, 500);
      const result = progressCoach(registered, { ...registered, league: played.league });
      const coach = coachOf(result);
      const bet = coach.bets[0];
      const won = pick === hit;
      expect(bet).toMatchObject({ status: won ? 'won' : 'lost', competition: career.league.name });
      expect(coach.finances.filter((entry) => entry.kind === 'bet-stake').map((entry) => entry.amount)).toEqual([-500]);
      expect(coach.finances.filter((entry) => entry.kind === 'bet-payout').map((entry) => entry.amount)).toEqual(won ? [coachBetPayout(bet)] : []);
      expect(coach.cash).toBe(coachOf(career).cash - 500 + coachOf(career).salary + (won ? coachBetPayout(bet) : 0));
      expect(coachOf(progressCoach(result, result)).finances).toEqual(coach.finances);
      expect(ownTeam(registered).budget).toBe(ownTeam(career).budget);
    }
  });

  it('não liquida uma aposta antiga pela partida homônima de uma nova temporada', () => {
    const career = managed();
    const fixture = coachBetFixtures(career)[0];
    const pending = respondBet(career, fixture.match.id, 'home', 100);
    const advanced = progressCoach(pending, leagueRound({ ...pending, season: 2 }));
    expect(coachOf(advanced).bets[0].status).toBe('pending');
    expect(coachOf(advanced).finances.some((entry) => entry.kind === 'bet-payout')).toBe(false);
  });
});
