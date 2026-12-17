import { describe, expect, it } from 'vitest';
import { loadFootbr2027 } from '../src/data/editions/footbr-2027';
import { createSystems } from '../src/engine/career/bootstrap';
import { nextSeason, seasonSeed } from '../src/engine/career/career';
import type { Career } from '../src/engine/career/career';
import { allCups, cupDay } from '../src/engine/career/cup';
import { availableJobs } from '../src/engine/career/board';
import { configuredLeague, createInternationalCareer, renewConfiguredLeagues } from '../src/engine/career/international';
import { advanceCalendar, nextManagedDate } from '../src/engine/career/internationalCalendar';
import { editionFixtureCount, leagueDefinition, leagueForSeason, regionalLeagueId, seasonDays } from '../src/engine/career/leagueCatalog';
import { seasonComplete, startCareerEvent, finishCareerEvent, simulateCareerEvent } from '../src/engine/career/progression';
import { prepareAiSponsors, signSponsor } from '../src/engine/career/sponsors';
import { allWorldLeagues, arrangeDivisions, ownTeam, worldLeagues, worldTeams } from '../src/engine/career/world';
import { advanceRoundClock, completeRoundSession } from '../src/engine/league/season';
import { aggregateScore, closeLeagueRound, fixturePhase, groupStandings, leagueComplete, phaseNames, promotedClubs, relegatedClubs, serieCLeagueFormat } from '../src/engine/league/phases';
import type { League, LeagueRound } from '../src/engine/models';
import { decodeSave, encodeSave } from '../src/engine/save/save';

const brazil = ['BR-A', 'BR-B', 'BR-C', 'BR-D'];
const league = (career: Career, id: string) => allWorldLeagues(career).find((item) => item.id === id)!;
const reload = (career: Career) => decodeSave(encodeSave({ career, progress: null, lastRound: null })).career;
const members = (division: League) => division.teams.map(({ id }) => id);

function managed(career: Career, id: string, teamId?: string): Career {
  const division = league(career, id);
  const selectedTeamId = teamId ?? division.teams[0].id;
  const selected = { ...career, ...arrangeDivisions(allWorldLeagues(career), division), selectedTeamId };
  return signSponsor(prepareAiSponsors({ ...selected, systems: createSystems(selected) }), 'raiz');
}

function finishFixtureRound(division: League, round: LeagueRound, seed: number, managedWinner?: string): League {
  const played: LeagueRound = { ...round, matches: round.matches.map((match) => ({ ...match, status: 'finished',
    score: match.homeTeamId === managedWinner ? { home: 3, away: 0 } : match.awayTeamId === managedWinner ? { home: 0, away: 3 }
      : round.leg === 1 ? { home: 1, away: 0 } : round.leg === 2 ? { home: 2, away: 1 } : { home: 1, away: 1 },
  })) };
  return closeLeagueRound({ ...division, schedule: division.schedule.map((item) => item === round ? played : item) }, round.round, seed);
}

function assertRest(career: Career) {
  const fixtureIds = new Set<string>();
  const byClub = new Map<string, number[]>();
  const dates = [...worldLeagues(career).flatMap((division) => division.schedule),
    ...allCups(career).flatMap((cup) => cup.rounds.map((round) => ({ day: cupDay(cup, round), matches: round.matches })))];
  for (const { day, matches } of dates) for (const match of matches) {
    if (fixtureIds.has(match.id)) throw new Error(`Partida duplicada: ${match.id}`);
    fixtureIds.add(match.id);
    for (const id of [match.homeTeamId, match.awayTeamId]) {
      const known = byClub.get(id) ?? [];
      known.push(day!);
      byClub.set(id, known);
    }
  }
  for (const [id, rounds] of byClub) {
    rounds.sort((a, b) => a - b);
    if (rounds.some((day, index) => index > 0 && day - rounds[index - 1] < 3)) throw new Error(`Descanso insuficiente para ${id}: ${rounds.join(',')}`);
  }
}

describe('pirâmide brasileira de 2027', () => {
  it('fecha a Série A em 38 rodadas com 380 jogos, campeão e quatro descensos', () => {
    const career = createInternationalCareer(19, brazil);
    let division = league(career, 'BR-A');
    const champion = division.teams[0].id;
    for (const round of division.schedule) division = finishFixtureRound(division, division.schedule[round.round - 1], career.seed, champion);
    expect(division.schedule).toHaveLength(38);
    expect(division.schedule.flatMap(({ matches }) => matches)).toHaveLength(380);
    expect(division.standings[0]).toMatchObject({ teamId: champion, played: 38, points: 114 });
    expect(relegatedClubs(division)).toEqual(division.standings.slice(-4).map(({ teamId }) => teamId));
  });

  it('resolve os playoffs da Série B com dois acessos diretos, dois no mata-mata e o título da fase regular', () => {
    const career = createInternationalCareer(67, brazil);
    let division = league(career, 'BR-B');
    const champion = division.teams[0].id;
    expect(division.schedule).toHaveLength(38);
    expect(division.schedule.flatMap(({ matches }) => matches)).toHaveLength(380);
    expect(promotedClubs(division)).toEqual([]);
    for (let i = 0; i < 38; i++) division = finishFixtureRound(division, division.schedule[i], career.seed, champion);
    const ranks = division.standings.map(({ teamId }) => teamId);
    const [first, second] = division.schedule.slice(-2);
    expect(promotedClubs(division)).toEqual(ranks.slice(0, 2));
    expect(relegatedClubs(division)).toEqual(ranks.slice(-4));
    expect(first.matches.map(({ homeTeamId, awayTeamId }) => [awayTeamId, homeTeamId])).toEqual([[ranks[2], ranks[5]], [ranks[3], ranks[4]]]);
    expect(second.matches.map(({ homeTeamId, awayTeamId }) => [homeTeamId, awayTeamId])).toEqual([[ranks[2], ranks[5]], [ranks[3], ranks[4]]]);
    expect(leagueComplete(division)).toBe(false);
    division = finishFixtureRound(division, first, career.seed);
    expect(promotedClubs(division)).toHaveLength(2);
    division = finishFixtureRound(division, second, career.seed, ranks[4]);
    expect(division.schedule.at(-1)!.matches.map(({ winnerTeamId, penalties }) => [winnerTeamId, penalties]))
      .toEqual([[ranks[2], undefined], [ranks[4], undefined]]);
    expect(promotedClubs(division)).toEqual([ranks[0], ranks[1], ranks[2], ranks[4]]);
    expect(division.standings[0].teamId).toBe(champion);
    expect(leagueComplete(division)).toBe(true);
  });

  it.each([[2027, 24, 23, 2], [2028, 28, 26, 6], [2029, 28, 26, 6]])(
    'gera os grupos e as fases decisivas da Série C de %i', (year, count, rounds, relegations) => {
      const career = createInternationalCareer(58, brazil);
      const definition = leagueForSeason(leagueDefinition('BR-C')!, year);
      const original = league(career, 'BR-C').teams;
      const teams = [...original, ...league(career, regionalLeagueId).teams.slice(0, count - original.length)];
      let division = configuredLeague(definition, teams, brazil, career.seed, year);
      const groups = division.phases!.groups;
      expect(groups.map(({ teamIds }) => teamIds.length)).toEqual(year === 2027 ? [24] : [14, 14]);
      expect(!!serieCLeagueFormat(division)?.provisional).toBe(year >= 2028);
      expect(division.schedule).toHaveLength(rounds);
      const fixtures = division.schedule.flatMap(({ matches }) => matches);
      for (const group of groups) for (const id of group.teamIds) {
        const opponents = fixtures.flatMap(({ homeTeamId, awayTeamId }) => homeTeamId === id ? [awayTeamId] : awayTeamId === id ? [homeTeamId] : []);
        expect(opponents).toHaveLength(rounds);
        expect(new Set(opponents)).toEqual(new Set(group.teamIds.filter((team) => team !== id)));
      }
      for (let i = 0; i < rounds; i++) division = finishFixtureRound(division, division.schedule[i], career.seed);
      const qualifiers = groups.flatMap((group) => groupStandings(division, group, career.seed).slice(0, group.advance).map(({ teamId }) => teamId));
      expect(qualifiers).toHaveLength(8);
      expect(division.phases!.quadrangulars!.map(({ teamIds }) => teamIds.length)).toEqual([4, 4]);
      expect(new Set(division.phases!.quadrangulars!.flatMap(({ teamIds }) => teamIds))).toEqual(new Set(qualifiers));
      expect(promotedClubs(division)).toEqual([]);
      expect(relegatedClubs(division)).toHaveLength(relegations);
      for (let i = rounds; i < division.schedule.length; i++) division = finishFixtureRound(division, division.schedule[i], career.seed);
      const final = division.schedule.at(-1)!.matches[0];
      expect(final.penalties?.home).not.toBe(final.penalties?.away);
      expect(division.standings.slice(0, 2).map(({ teamId }) => teamId)).toEqual([final.winnerTeamId,
        final.winnerTeamId === final.homeTeamId ? final.awayTeamId : final.homeTeamId]);
      expect(promotedClubs(division)).toHaveLength(4);
      expect(division.schedule.flatMap(({ matches }) => matches)).toHaveLength(editionFixtureCount(definition, brazil, year));
    },
  );

  it('reconstitui o regulamento de uma carreira de pirâmide anterior a esta revisão', () => {
    const initial = createInternationalCareer(51, brazil);
    const settings = { ...initial.settings!, pyramidVersion: 1 as const };
    const leagues = allWorldLeagues(initial).map((item) => item.id === regionalLeagueId ? item
      : configuredLeague(leagueForSeason(leagueDefinition(item.id)!, 2027), item.teams, brazil, initial.seed, 2027, 1));
    const old = managed({ ...initial, ...arrangeDivisions(leagues, leagues[0]), settings }, 'BR-C');
    const next = nextSeason(advanceCalendar(old, seasonDays - 1, true));
    const restored = reload(next);
    expect(restored.settings?.pyramidVersion).toBe(1);
    expect(league(restored, 'BR-C').schedule).toHaveLength(26);
    expect(league(restored, 'BR-C').phases!.finalRound).toBe(26);
    expect(league(restored, 'BR-C').schedule).toEqual(league(next, 'BR-C').schedule);
  }, 30000);

  it('bloqueia movimentações antes das fases decisivas e detecta duplicidade de clubes', () => {
    const career = createInternationalCareer(87, brazil);
    const clubs = worldTeams(career);
    expect(() => renewConfiguredLeagues(career, clubs, career.seed)).toThrow(/Acessos ou rebaixamentos inconsistentes/);
    expect(() => renewConfiguredLeagues(career, [...clubs.slice(1), clubs[1]], career.seed)).toThrow(/preservar todos os clubes/);
  });

  it('distribui os 160 clubes e abre a segunda fase com os quatro primeiros de cada grupo', () => {
    const career = createInternationalCareer(703, brazil);
    expect(brazil.map((id) => league(career, id).teams.length)).toEqual([20, 20, 24, 96]);
    let division = league(career, 'BR-D');
    const seed = seasonSeed(career);
    expect(division.phases!.groups.map((group) => group.id)).toEqual(Array.from({ length: 16 }, (_, i) => `A${i + 1}`));
    expect(new Set(division.phases!.groups.flatMap((group) => group.teamIds)).size).toBe(96);
    for (const group of division.phases!.groups) {
      expect(group.teamIds).toHaveLength(6);
      const states = group.teamIds.map((id) => division.teams.find((team) => team.id === id)!.state);
      expect(states.every((state) => states.filter((entry) => entry === state).length <= 3)).toBe(true);
      for (const id of group.teamIds) {
        const games = division.schedule.flatMap((round) => round.matches).filter((match) => match.homeTeamId === id || match.awayTeamId === id);
        expect(games).toHaveLength(10);
        expect(games.filter((match) => match.homeTeamId === id)).toHaveLength(5);
      }
    }
    for (let i = 0; i < 10; i++) division = finishFixtureRound(division, division.schedule[i], seed);
    const topFour = division.phases!.groups.flatMap((group) => groupStandings(division, group, seed).filter((standing) => standing.qualified).map(({ teamId }) => teamId));
    const participants = division.schedule[10].matches.flatMap(({ homeTeamId, awayTeamId }) => [homeTeamId, awayTeamId]);
    expect(new Set(participants)).toEqual(new Set(topFour));
    expect(participants).toHaveLength(64);
    expect(division.schedule[10].day).toBeLessThan(division.schedule[11].day!);
  });

  it('resolve todos os confrontos no agregado, com pênaltis no mata-mata e campanha nos playoffs', () => {
    const career = createInternationalCareer(18, brazil);
    let division = league(career, 'BR-D');
    for (let i = 0; i < division.schedule.length; i++) division = finishFixtureRound(division, division.schedule[i], career.seed);
    const tieSizes = new Map<string, number>();
    for (const [i, round] of division.schedule.entries()) if (round.leg === 2) for (const [index, match] of round.matches.entries()) {
      const first = division.schedule[i - 1].matches[index];
      const phase = fixturePhase(round, match)!;
      tieSizes.set(phase, (tieSizes.get(phase) ?? 0) + 1);
      expect(first.homeTeamId).toBe(match.awayTeamId);
      expect(aggregateScore(first, match)).toEqual({ home: 2, away: 2 });
      if (phase === phaseNames.playoffs) {
        expect(match.penalties).toBeUndefined();
        expect(match.winnerTeamId).toBe(match.homeTeamId);
      } else expect(match.penalties?.home).not.toBe(match.penalties?.away);
    }
    expect([...tieSizes.values()]).toEqual([32, 16, 8, 4, 2, 2, 1]);
    expect(division.schedule.flatMap(({ matches }) => matches)).toHaveLength(610);
    expect(division.phases!.guaranteed).toHaveLength(32);
    expect(promotedClubs(division)).toHaveLength(6);
    expect(relegatedClubs(division)).toEqual([]);
    expect(division.standings[0].teamId).toBe(division.schedule.at(-1)!.matches[0].winnerTeamId);
    const semifinals = division.schedule.find((round) => round.phase === phaseNames.semifinals && round.leg === 1)!;
    for (const match of semifinals.matches.slice(0, 2)) {
      expect(promotedClubs(division)).toEqual(expect.arrayContaining([match.homeTeamId, match.awayTeamId]));
    }
  });

  it('retoma partida e rodada ao vivo da Série D no mesmo calendário', () => {
    let career = managed(createInternationalCareer(89, ['BR-D']), 'BR-D');
    while (nextManagedDate(career)?.cup) career = simulateCareerEvent(career, null).career;
    career = advanceCalendar(career);
    const session = startCareerEvent(career, null).session;
    expect(session.fixtures).toHaveLength(48);
    const running = advanceRoundClock(session, 26);
    const lineups = Object.fromEntries(running.games.flatMap(({ home, away, initialHomeLineup, initialAwayLineup }) =>
      [[home.team.id, initialHomeLineup], [away.team.id, initialAwayLineup]]));
    const data = { career, lastRound: null, progress: { minute: 26, clock: 26, commands: [], lineups } };
    const encoded = encodeSave(data);
    const restored = decodeSave(encoded);
    expect(JSON.parse(encoded).version).toBe(4);
    expect(restored.progress).toEqual(data.progress);
    expect(restored.career.league.schedule).toEqual(career.league.schedule);
    const resumed = advanceRoundClock(startCareerEvent(restored.career, null).session, 26);
    expect(resumed.games).toEqual(running.games);
    const result = finishCareerEvent(restored.career, 'league', completeRoundSession(resumed));
    expect(result.league.schedule[0].matches.every((match) => match.status === 'finished')).toBe(true);
    expect(result.league.schedule[0].matches.find((match) => match.managedCoach)?.commentary).toBeDefined();
    expect(reload(result).league.standings).toEqual(result.league.standings);
  });

  it('trata a transição da C quando a Série D está desativada', async () => {
    const initial = managed(createInternationalCareer(15, ['BR-C'], await loadFootbr2027()), 'BR-C');
    expect(league(initial, 'BR-D').schedule).toEqual([]);
    expect(league(initial, 'BR-C').rules).toMatchObject({ relegationSpots: 0, promotionSpots: 0 });
    const next = nextSeason(advanceCalendar(initial, seasonDays - 1, true));
    expect(league(next, 'BR-C').teams).toHaveLength(28);
    expect(league(next, 'BR-D').schedule).toEqual([]);
    expect(members(league(next, 'BR-D'))).toEqual(members(league(initial, 'BR-D')));
    expect(members(league(next, 'BR-C')).filter((id) => members(league(initial, regionalLeagueId)).includes(id))).toHaveLength(4);
    expect(reload(next).season).toBe(2);
  }, 30000);

  it('leva o mesmo clube da D à A com as transições do save', () => {
    let career = managed(createInternationalCareer(901, brazil), 'BR-D');
    const teamId = career.selectedTeamId!;
    for (const target of ['BR-C', 'BR-B', 'BR-A']) {
      const active = new Set(worldLeagues(career).map(({ id }) => id));
      const seed = seasonSeed(career);
      const fixtures = allWorldLeagues(career).map((original) => {
        let division = original;
        if (!active.has(division.id)) return division;
        for (let i = 0; i < division.schedule.length; i++) division = finishFixtureRound(division, division.schedule[i], seed, teamId);
        return division;
      });
      career = { ...career, ...arrangeDivisions(fixtures, fixtures[0]) };
      career = reload(nextSeason(advanceCalendar(career, seasonDays - 1, true)));
      expect(career.league.id).toBe(target);
      expect(ownTeam(career).id).toBe(teamId);
    }
    expect(career.history.map(({ division }) => division)).toEqual([4, 3, 2]);
  }, 30000);

  it('mantém a pirâmide, os clubes, o histórico e as contas por dez temporadas', () => {
    let career = managed(createInternationalCareer(20270301, brazil), 'BR-D');
    const initialIds = worldTeams(career).map(({ id }) => id).sort();
    const firstRoster = new Map(worldTeams(career).filter((club) => club.leagueId === 'BR-D' || club.leagueId === regionalLeagueId)
      .map((club) => [club.id, club.squad.find((player) => player.age < 25 && player.contract!.yearsRemaining > 1)!]));
    let lostSeat = false;
    let returned = false;
    const outside = new Set<string>();
    const balances: { year: number; negative: number; median: number }[] = [];
    const start = performance.now();
    for (let year = 2027; year <= 2036; year++) {
      const roundCount = year === 2027 ? 23 : 26;
      const divisionC = league(career, 'BR-C');
      const divisionD = league(career, 'BR-D');
      expect(divisionC.schedule).toHaveLength(roundCount);
      expect(divisionC.teams).toHaveLength(year === 2027 ? 24 : 28);
      expect(divisionC.phases!.groups.map((group) => group.teamIds.length)).toEqual(year === 2027 ? [24] : [14, 14]);
      expect(divisionD.teams).toHaveLength(96);
      expect(worldTeams(career).map(({ id }) => id).sort()).toEqual(initialIds);
      if (year === 2027) {
        career = advanceCalendar(career, 230, true);
        expect(seasonComplete(career)).toBe(false);
        const restored = reload(career);
        expect(league(restored, 'BR-D').schedule).toEqual(league(career, 'BR-D').schedule);
        expect(league(restored, 'BR-D').phases).toEqual(league(career, 'BR-D').phases);
        career = restored;
      }
      career = advanceCalendar(career, seasonDays - 1, true);
      expect(seasonComplete(career)).toBe(true);
      assertRest(career);
      const finishedD = league(career, 'BR-D');
      const finishedC = league(career, 'BR-C');
      const finishedB = league(career, 'BR-B');
      const award = career.systems.competitionAwards!.find((item) => item.id === 'BR-D' && item.season === career.season)!;
      expect(award.players).toHaveLength(4);
      expect(award.selection?.players).toHaveLength(11);
      expect(award.coach).toBeTruthy();
      expect(award.promoted.map(({ teamId }) => teamId)).toEqual(promotedClubs(finishedD));
      expect(promotedClubs(finishedD)).toHaveLength(6);
      expect(promotedClubs(finishedC)).toHaveLength(4);
      expect(relegatedClubs(finishedC)).toHaveLength(year === 2027 ? 2 : 6);
      expect(promotedClubs(finishedB)).toHaveLength(4);
      expect(finishedB.schedule.slice(-2).every((round) => round.phase === phaseNames.playoffs)).toBe(true);
      expect(finishedC.schedule.filter((round) => round.phase === phaseNames.quadrangulars)).toHaveLength(6);
      expect(finishedC.schedule.filter((round) => round.phase === phaseNames.final)).toHaveLength(2);
      const next = nextSeason(career);
      expect(members(league(next, 'BR-C'))).toEqual(expect.arrayContaining([...promotedClubs(finishedD), ...relegatedClubs(finishedB)]));
      expect(members(league(next, 'BR-D'))).toEqual(expect.arrayContaining(relegatedClubs(finishedC)));
      expect(members(league(next, 'BR-B'))).toEqual(expect.arrayContaining(promotedClubs(finishedC)));
      expect(members(league(next, 'BR-A'))).toEqual(expect.arrayContaining(promotedClubs(finishedB)));
      const retained = finishedD.phases!.guaranteed!.filter((id) => !promotedClubs(finishedD).includes(id));
      expect(members(league(next, 'BR-D'))).toEqual(expect.arrayContaining(retained));
      const reserves = league(next, regionalLeagueId);
      expect(reserves.schedule).toEqual([]);
      const relegatedWithoutSlot = reserves.teams.filter((team) => members(divisionD).includes(team.id));
      lostSeat ||= relegatedWithoutSlot.length > 0;
      returned ||= members(league(next, 'BR-D')).some((id) => outside.has(id));
      for (const team of relegatedWithoutSlot) outside.add(team.id);
      if (year === 2027) {
        const club = relegatedWithoutSlot.find((team) => {
          const player = firstRoster.get(team.id);
          return player && team.squad.some(({ id }) => id === player.id);
        })!;
        const before = firstRoster.get(club.id)!;
        const after = club.squad.find(({ id }) => id === before.id)!;
        expect(after.age).toBe(before.age + 1);
        expect(after.contract?.yearsRemaining).toBe(before.contract!.yearsRemaining - 1);
        const staying = nextSeason({ ...career, ...arrangeDivisions(allWorldLeagues(career), finishedD), selectedTeamId: club.id,
          systems: { ...career.systems, board: { ...career.systems.board, teamId: club.id }, coach: undefined } });
        expect(staying.league.id).toBe(regionalLeagueId);
        expect(ownTeam(staying).id).toBe(club.id);
        expect(staying.systems.coach?.stints.at(-2)?.movement).toBe('national-seat-lost');
        expect(advanceCalendar(staying, 14).settings!.day).toBe(14);
        expect(availableJobs(staying).length).toBeGreaterThan(0);
      }
      const lower = [...reserves.teams, ...league(next, 'BR-D').teams].sort((a, b) => a.budget - b.budget);
      balances.push({ year, negative: lower.filter(({ budget }) => budget < 0).length, median: lower[Math.floor(lower.length / 2)].budget });
      expect(lower.filter(({ budget }) => budget < 0).length).toBeLessThan(lower.length / 4);
      expect(lower[Math.floor(lower.length / 2)].budget).toBeLessThan(25_000_000);
      career = next;
    }
    expect(lostSeat && returned).toBe(true);
    const restored = reload(career);
    expect(restored.systems.competitionAwards?.filter((item) => item.id === 'BR-D')).toHaveLength(10);
    expect(restored.systems.calendarHistory?.filter((item) => item.id === 'BR-D')).toHaveLength(10);
    expect(restored.systems.calendarHistory?.find((item) => item.id === 'BR-D')?.guaranteedTeamIds).toHaveLength(32);
    expect(restored.season).toBe(11);
    console.info(`Pirâmide brasileira, dez temporadas em ${((performance.now() - start) / 1000).toFixed(1)}s`, balances);
  }, 240000);
});
