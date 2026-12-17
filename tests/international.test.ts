import { describe, expect, it } from 'vitest';
import { buyPlayer, askingPrice, nextSeason, createCareer, seasonSeed } from '../src/engine/career/career';
import { createSystems } from '../src/engine/career/bootstrap';
import { createInternationalCareer } from '../src/engine/career/international';
import { advanceCalendar } from '../src/engine/career/internationalCalendar';
import { careerDate, legacyLeagueCatalog, seasonDays } from '../src/engine/career/leagueCatalog';
import { availableJobs, takeJob } from '../src/engine/career/board';
import { coachOf, setCoach, careerWeek } from '../src/engine/career/coach';
import { allCups, cupDay } from '../src/engine/career/cup';
import { canSell, signingInterest } from '../src/engine/career/market';
import { prepareAiSponsors, signSponsor } from '../src/engine/career/sponsors';
import { seasonComplete, simulateCareerEvent } from '../src/engine/career/progression';
import { allWorldLeagues, ownTeam, replaceTeams, worldLeagues, worldTeams } from '../src/engine/career/world';
import { decodeSave, encodeSave } from '../src/engine/save/save';
import { playRound } from '../src/engine/league';
import { offerYouth, scoutYouth, youthCandidates, youthEvaluation } from '../src/engine/career/youthMarket';
import type { Career } from '../src/engine/career/career';

function managed(draft: Career): Career {
  const career = { ...draft, selectedTeamId: draft.league.teams[0].id };
  career.systems = createSystems(career);
  return signSponsor(prepareAiSponsors(setCoach(career, coachOf(career))), 'raiz');
}

const reload = (career: Career) => decodeSave(encodeSave({ career, progress: null, lastRound: null })).career;
const leagueIds = legacyLeagueCatalog.map((entry) => entry.id);

function assertCalendar(career: Career) {
  const played = new Set<string>();
  const fixtures = new Set<string>();
  const matches = [
    ...worldLeagues(career).flatMap((league) => league.schedule.map((round) => ({ day: round.day, matches: round.matches }))),
    ...allCups(career).flatMap((cup) => cup.rounds.map((round) => ({ day: cupDay(cup, round), matches: round.matches }))),
  ];
  for (const { day, matches: games } of matches) for (const match of games) {
    if ([match.homeTeamId, match.awayTeamId].some((id) => played.has(`${day}:${id}`)) || fixtures.has(match.id)) throw new Error(`Conflito na data ${day}: ${match.id}`);
    played.add(`${day}:${match.homeTeamId}`);
    played.add(`${day}:${match.awayTeamId}`);
    fixtures.add(match.id);
  }
}

describe('carreiras com ligas internacionais', () => {
  it('rejeita seleção vazia e guarda as ligas inativas para o mercado', () => {
    expect(() => createInternationalCareer(42, [])).toThrow('Selecione');
    expect(() => createInternationalCareer(42, ['XXX'])).toThrow('Selecione');
    const career = reload(managed(createInternationalCareer(42, ['GER-1'])));
    expect(worldLeagues(career).map((league) => league.id)).toEqual(['GER-1']);
    expect(career.league.teams).toHaveLength(18);
    expect(career.league.schedule).toHaveLength(34);
    const english = allWorldLeagues(career).find((league) => league.id === 'ENG-1')!;
    expect(english.teams).toHaveLength(20);
    expect(english.schedule).toEqual([]);
    expect(english.standings).toEqual([]);
    expect(reload(managed(createCareer(42, true))).settings).toBeUndefined();
  });

  it('simula datas independentes, gera as mesmas estatísticas essenciais e mantém a partida controlada detalhada', () => {
    const initial = managed(createInternationalCareer(42, ['BR-A', 'ENG-1', 'ARG-1']));
    const english = worldLeagues(initial).find((league) => league.id === 'ENG-1')!;
    const argentina = worldLeagues(initial).find((league) => league.id === 'ARG-1')!;
    expect(argentina.schedule).toHaveLength(27);
    expect(new Set(english.schedule.map((round) => careerDate(initial.settings!, 1, round.day!).getUTCFullYear())).size).toBe(2);
    const detailed = playRound(english, seasonSeed(initial));
    const compact = playRound(english, seasonSeed(initial), {}, true);
    expect(compact.standings).toEqual(detailed.standings);
    expect(compact.schedule[0].matches.map((match) => match.events)).toEqual(detailed.schedule[0].matches.map((match) => match.events));
    expect(compact.schedule[0].matches.every((match) => !match.commentary && !!match.statistics)).toBe(true);
    const world = advanceCalendar(initial, 56);
    expect(world.settings!.day).toBe(56);
    expect(worldLeagues(world).find((league) => league.id === 'ENG-1')!.standings[0].played).toBeGreaterThan(0);
    expect(world.league.standings[0].played).toBe(0);
    const result = simulateCareerEvent(world, null);
    expect(result.competition).toBe('state');
    expect(result.career.settings!.day).toBeGreaterThan(56);
    expect(result.career.systems.stateCups!.flatMap((cup) => cup.rounds[0].matches).some((match) => match.managedCoach && match.commentary)).toBe(true);
    expect(reload(result.career).settings).toEqual(result.career.settings);
    assertCalendar(result.career);
  });

  it('negocia com clubes de segundo plano e leva o treinador a outro país sem contornar punições', () => {
    const initial = managed(createInternationalCareer(43, ['BR-A', 'POR-1']));
    const seller = worldTeams(initial).find((team) => team.countryId === 'ARG')!;
    const player = seller.squad.find((candidate) => canSell(seller, candidate))!;
    const price = askingPrice(player);
    const salary = signingInterest(player, ownTeam(initial), seller).salary;
    const poor = replaceTeams(initial, [{ ...ownTeam(initial), budget: price }]);
    expect(() => buyPlayer(poor, player.id, price, salary, 3, 1)).toThrow('reserva');
    const funded = replaceTeams(initial, [{ ...ownTeam(initial), budget: 30_000_000 }]);
    const bought = buyPlayer(funded, player.id, price, salary, 3, 1);
    expect(worldTeams(bought).flatMap((team) => team.squad).filter((candidate) => candidate.id === player.id)).toHaveLength(1);
    expect(ownTeam(bought).budget).toBe(30_000_000 - price);
    const advanced = advanceCalendar(bought, 195, true);
    const experienced = setCoach(advanced, { ...coachOf(advanced), reputation: 90, integrity: 85 });
    const overseas = availableJobs(experienced).find((team) => team.countryId === 'POR')!;
    expect(overseas).toBeDefined();
    const sanctioned = setCoach(experienced, { ...coachOf(experienced), suspendedUntil: careerWeek(experienced) + 2 });
    expect(availableJobs(sanctioned)).toEqual([]);
    expect(() => takeJob(sanctioned, overseas.id)).toThrow('indisponível');
    const moved = reload(takeJob(experienced, overseas.id));
    expect(ownTeam(moved).countryId).toBe('POR');
    expect(moved.settings?.day).toBe(experienced.settings?.day);
    expect(coachOf(moved)).toMatchObject({ reputation: 90, integrity: 85 });
    expect(moved.systems.jobs.at(-1)?.fromId).toBe(initial.selectedTeamId);
  });

  it('observa e contrata um jovem estrangeiro preservando o clube formador', () => {
    const draft = managed(createInternationalCareer(42, ['BR-A']));
    const funded = replaceTeams(draft, [{ ...ownTeam(draft), budget: 20_000_000 }]);
    const { team, prospect } = youthCandidates(funded).find((row) => row.team.countryId === 'POR')!;
    const scouted = scoutYouth(funded, prospect.player.id, 1);
    const report = youthEvaluation(scouted, ownTeam(scouted).id, prospect);
    expect(report.level).toBe(1);
    const signed = offerYouth(scouted, prospect.player.id, Math.ceil(report.price * 1.24), 1).career;
    expect(signed.systems.academy.prospects.find(({ player }) => player.id === prospect.player.id)?.player)
      .toMatchObject({ nationality: 'Portugal', academyClubId: team.id });
    expect(reload(signed).systems.transfers.at(-1)).toMatchObject({ fromId: team.id, toId: ownTeam(signed).id });
  });

  it('conclui cinco temporadas com as dez ligas, mantendo campeões, acessos, copas e arquivos', () => {
    let career = managed(createInternationalCareer(2026, leagueIds, undefined, { legacySpain: true }));
    const original = worldTeams(career).flatMap((team) => team.squad).find((player) => player.age >= 35)!;
    const youth = worldTeams(career).flatMap((team) => team.squad).find((player) => player.age === 18)!;
    const english = worldLeagues(career).find((league) => league.id === 'ENG-1')!;
    const tiers = [...english.teams].sort((a, b) => a.reputation - b.reputation);
    const monitored = [tiers[0], tiers[Math.floor(tiers.length / 2)], tiers.at(-1)!];
    for (let year = 1; year <= 5; year++) {
      career = advanceCalendar(career, seasonDays - 1, true);
      expect(seasonComplete(career)).toBe(true);
      assertCalendar(career);
      const editions = career.systems.competitionAwards?.filter((award) => award.season === year && award.kind === 'league');
      expect(editions).toHaveLength(10);
      expect(editions?.every((award) => award.champion && award.coach && award.selection && award.players.length === 4)).toBe(true);
      const promoted = career.systems.competitionAwards!.find((award) => award.season === year && award.id === 'BR-B')!.promoted.map((club) => club.teamId);
      if (year > 1) expect(career.systems.continentalCups?.some((cup) => cup.rounds[0].matches.some((match) => match.homeTeamId.startsWith('club-ARG')))).toBe(true);
      career = nextSeason(career, true);
      for (const team of monitored) expect(worldTeams(career).find((club) => club.id === team.id)!.budget).toBeGreaterThan(-team.payroll * 12);
      if (year === 1) expect(worldTeams(career).flatMap((team) => team.squad).find((player) => player.id === youth.id)?.age).toBe(19);
      expect(career.settings!.day).toBe(0);
      expect(promoted.every((id) => allWorldLeagues(career).find((league) => league.id === 'BR-A')!.teams.some((club) => club.id === id))).toBe(true);
    }
    const restored = reload(career);
    expect(restored.season).toBe(6);
    expect(restored.systems.calendarHistory!.filter((entry) => leagueIds.includes(entry.id))).toHaveLength(50);
    expect(restored.systems.transfers.some((t) => !!t.fromId && worldTeams(restored).find((team) => team.id === t.fromId)?.countryId !== worldTeams(restored).find((team) => team.id === t.toId)?.countryId)).toBe(true);
    expect(worldTeams(restored).flatMap((team) => team.squad).some((player) => player.id === original.id)).toBe(false);
    const players = worldTeams(restored).flatMap((team) => team.squad.map((player) => player.id));
    expect(new Set(players).size).toBe(players.length);
  }, 180000);
});
