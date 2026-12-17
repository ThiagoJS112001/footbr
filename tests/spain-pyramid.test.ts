import { describe, expect, it } from 'vitest';
import type { League } from '../src/engine/models';
import { createSystems } from '../src/engine/career/bootstrap';
import { availableJobs, takeJob } from '../src/engine/career/board';
import { askingPrice, buyPlayer, leagueSeed, nextSeason, type Career } from '../src/engine/career/career';
import { coachOf, setCoach } from '../src/engine/career/coach';
import { createInternationalCareer } from '../src/engine/career/international';
import { advanceCalendar } from '../src/engine/career/internationalCalendar';
import { careerDate, careerSeasonEnd, spanishLeagueIds, spanishReserveId } from '../src/engine/career/leagueCatalog';
import { canSell, signingInterest } from '../src/engine/career/market';
import { seasonComplete } from '../src/engine/career/progression';
import { prepareSpanishEligibility, spanishMembership } from '../src/engine/career/spain';
import { spanishEuropeanPlaces } from '../src/engine/career/spainRules';
import { allWorldLeagues, arrangeDivisions, ownTeam, replaceTeams, worldTeams } from '../src/engine/career/world';
import { calculateStandings } from '../src/engine/league';
import { aggregateScore, closeLeagueRound, leagueChampions, leagueComplete, promotedClubs, relegatedClubs } from '../src/engine/league/phases';
import { advanceRoundClock, completeRoundSession, finishRound, roundEndClock, startRound } from '../src/engine/league/season';
import { decodeSave, encodeSave } from '../src/engine/save/save';

const getLeague = (career: Career, id: string) => allWorldLeagues(career).find((league) => league.id === id)!;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const dump = (career: Career) => encodeSave({ career, progress: null, lastRound: null });
const reload = (career: Career) => decodeSave(dump(career)).career;

function manage(career: Career, leagueId: string): Career {
  const league = getLeague(career, leagueId);
  const next = { ...career, ...arrangeDivisions(allWorldLeagues(career), league), selectedTeamId: league.teams[0].id };
  return { ...next, systems: createSystems(next) };
}

function scriptedRound(league: League, seed: number, strength: Map<string, number>, draws = false) {
  const stage = league.schedule.find(({ matches }) => matches.some(({ status }) => status === 'scheduled'))!;
  const schedule = league.schedule.map((round) => round !== stage ? round : { ...round, matches: round.matches.map((match) => ({
    ...match, status: 'finished' as const, score: draws ? { home: 0, away: 0 }
      : (strength.get(match.homeTeamId) ?? 0) > (strength.get(match.awayTeamId) ?? 0) ? { home: 1, away: 0 } : { home: 0, away: 1 },
    ...(draws && stage.leg === 2 ? { extraTime: true as const } : {}),
  })) });
  return closeLeagueRound({ ...league, schedule }, stage.round, seed);
}

function scriptedSeason(league: League, seed: number, favorites: string[] = []) {
  const strength = new Map([...favorites, ...league.teams.map(({ id }) => id).filter((id) => !favorites.includes(id))]
    .map((id, index, ids) => [id, ids.length - index]));
  while (!leagueComplete(league)) league = scriptedRound(league, seed, strength);
  return league;
}

describe('pirâmide espanhola', () => {
  it('agenda 380, 462 e 760 partidas na fase regular e regionaliza 40 clubes em grupos de 20', () => {
    const career = createInternationalCareer(42, ['ESP-1']);
    expect(career.settings!.activeLeagueIds).toEqual(spanishLeagueIds);
    expect(career.settings!.startDate).toBe('2027-07-01');
    const leagues = spanishLeagueIds.map((id) => getLeague(career, id));
    expect(leagues.map((league) => [league.teams.length, league.schedule.length, league.schedule.flatMap(({ matches }) => matches).length]))
      .toEqual([[20, 38, 380], [22, 42, 462], [40, 38, 760]]);
    expect(leagues[2].phases!.groups.map(({ id, teamIds }) => [id, teamIds.length])).toEqual([['Grupo 1', 20], ['Grupo 2', 20]]);
    for (const group of leagues[2].phases!.groups) expect(leagues[2].schedule.flatMap(({ matches }) => matches)
      .filter(({ homeTeamId, awayTeamId }) => group.teamIds.includes(homeTeamId) && group.teamIds.includes(awayTeamId))).toHaveLength(380);
    for (const league of leagues) {
      expect(new Set(league.schedule.map(({ day }) => careerDate(career.settings!, 1, day!).getUTCFullYear()))).toEqual(new Set([2027, 2028]));
      expect(league.teams.every((club) => club.squad.length >= 23 && club.latitude && club.longitude)).toBe(true);
    }
    expect(getLeague(career, spanishReserveId).schedule).toEqual([]);
    expect(new Set(worldTeams(career).filter(({ countryId }) => countryId === 'ESP').map(({ name }) => name)).size).toBe(112);
    expect(leagues.map((league) => Math.min(...league.teams.map(({ stadium }) => stadium.capacity)))).toEqual([21_760, 9_520, 3_536]);
  });

  it('projeta as vagas da LaLiga e aceita ajustes por desempenho europeu e campeão de copa', () => {
    expect(spanishEuropeanPlaces(2027).map(({ position }) => position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(spanishEuropeanPlaces(2027, { championsLeague: 4, europaLeague: 1, conferenceLeague: 1,
      performanceSpot: true, cupWinnerPosition: 4 }).slice(-3)).toEqual([
      { position: 6, competition: 'Europa League' }, { position: 7, competition: 'Europa League' },
      { position: 8, competition: 'Conference League' },
    ]);
  });

  it('usa confrontos diretos apenas quando completos, com minitabela para empates múltiplos', () => {
    const definition = getLeague(createInternationalCareer(1, ['ESP-3']), 'ESP-1');
    const [a, b, c, d, e] = definition.teams;
    const results = [[a, b, 2, 0], [b, a, 1, 0], [a, c, 1, 0], [c, a, 1, 0], [b, c, 0, 2], [c, b, 1, 2],
      [b, d, 8, 0], [a, d, 1, 0], [c, e, 1, 0]] as const;
    const league = { ...definition, teams: [b, c, d, a, e], schedule: results.map(([home, away, scoreA, scoreB], index) => ({
      round: index + 1, matches: [{ ...definition.schedule[0].matches[0], homeTeamId: home.id, awayTeamId: away.id,
        status: 'finished' as const, score: { home: scoreA, away: scoreB } }],
    })) };
    const rank = (value: League) => calculateStandings(value, 70).slice(0, 3).map((row) => row.teamId);
    expect(rank(league)).toEqual([c.id, a.id, b.id]);
    expect(rank({ ...league, teams: [...league.teams].reverse() })).toEqual(rank(league));
    const two = { ...league, schedule: league.schedule.filter(({ round }) => [1, 2, 7, 8].includes(round)) };
    expect(rank(two).slice(0, 2)).toEqual([a.id, b.id]);
    const provisional = { ...two, schedule: two.schedule.filter(({ round }) => round !== 2).concat([{
      round: 9, matches: [{ ...league.schedule[6].matches[0], awayTeamId: e.id }],
    }]) };
    expect(rank(provisional)[0]).toBe(b.id);
  });

  it('resolve o acesso direto, repassa vagas de filiais e equilibra descensos administrativos', () => {
    const career = createInternationalCareer(79, ['ESP-3']);
    const first = getLeague(career, 'ESP-1');
    const second = getLeague(career, 'ESP-2');
    const third = getLeague(career, 'ESP-3');
    const affiliate = second.teams.find(({ parentClubId }) => parentClubId)!;
    const top = scriptedSeason(first, 79, first.teams.filter(({ id }) => id !== affiliate.parentClubId).map(({ id }) => id));
    expect(leagueChampions(top)).toEqual([first.teams.find(({ id }) => id !== affiliate.parentClubId)!.id]);
    expect(relegatedClubs(top)).toHaveLength(3);
    expect(relegatedClubs(top)).toContain(affiliate.parentClubId);
    const middle = scriptedSeason(prepareSpanishEligibility(second, [top, second, third]), 79, [affiliate.id]);
    expect(leagueChampions(middle)).toEqual([affiliate.id]);
    const eligible = middle.standings.filter(({ teamId }) => !second.teams.find(({ id }) => id === teamId)!.parentClubId);
    expect(middle.phases!.promoted).toEqual(eligible.slice(0, 3).map(({ teamId }) => teamId));
    expect(relegatedClubs(middle)).toHaveLength(4);
    expect(relegatedClubs(middle)).toContain(affiliate.id);
    const semis = middle.schedule[42].matches;
    const position = (league: League, id: string) => league.standings.find(({ teamId }) => teamId === id)!.position;
    expect(semis.map(({ homeTeamId, awayTeamId }) => [position(middle, awayTeamId), position(middle, homeTeamId)]))
      .toEqual([[eligible[2].position, eligible[5].position], [eligible[3].position, eligible[4].position]]);
    const bottom = scriptedSeason(prepareSpanishEligibility(third, [top, middle, third]), 79);
    expect(leagueChampions(bottom)).toHaveLength(2);
    expect(promotedClubs(bottom)).toHaveLength(4);
    expect(relegatedClubs(bottom)).toHaveLength(10);
    const groupSeed = (id: string) => [bottom.phases!.groups.findIndex(({ teamIds }) => teamIds.includes(id)) + 1, bottom.phases!.playoffSeeds![id] + 1];
    expect(bottom.schedule[38].matches.map(({ homeTeamId, awayTeamId }) => [groupSeed(awayTeamId), groupSeed(homeTeamId)]))
      .toEqual([[[1, 2], [2, 5]], [[2, 3], [1, 4]], [[2, 2], [1, 5]], [[1, 3], [2, 4]]]);
    expect(bottom.schedule[40].matches.map(({ homeTeamId, awayTeamId }) => [homeTeamId, awayTeamId].sort())).toEqual([
      bottom.schedule[39].matches.slice(0, 2).map(({ winnerTeamId }) => winnerTeamId!).sort(),
      bottom.schedule[39].matches.slice(2).map(({ winnerTeamId }) => winnerTeamId!).sort(),
    ]);
    const tier = spanishMembership([top, middle, bottom], worldTeams(career), 2028, 79);
    expect(tier.get(affiliate.id)).toBe(3);
    expect(tier.get(affiliate.parentClubId!)).toBe(2);
  });

  it('usa o próprio relógio do motor até 120 quando há empate no agregado e decide pela semente se persistir', () => {
    const career = createInternationalCareer(55, ['ESP-2']);
    let league = getLeague(career, 'ESP-2');
    league = prepareSpanishEligibility(league, allWorldLeagues(career));
    const seed = leagueSeed(career, league);
    for (let round = 0; round < 43; round++) league = scriptedRound(league, seed, new Map(), true);
    const mutedGoals = { ...startRound(league, seed) };
    mutedGoals.games = mutedGoals.games.map((game) => ({ ...game, config: { ...game.config, goalOnTargetProbability: 0, goalMin: 0, goalMax: 0 } }));
    const at90 = advanceRoundClock(mutedGoals, 90);
    expect(roundEndClock(at90)).toBe(120);
    expect(at90.games.every((game) => game.minute === 90 && game.config.minutes === 120)).toBe(true);
    const played = finishRound(league, completeRoundSession(at90));
    expect(played.schedule[43].matches.every((match) => match.extraTime && !match.penalties && match.winnerTeamId === match.homeTeamId)).toBe(true);
    expect(played.schedule[43].matches.every((match, index) => aggregateScore(played.schedule[42].matches[index], match)?.home === 0)).toBe(true);
    const extraGoal = { ...played.schedule[43].matches[0], score: { home: 0, away: 1 },
      events: [{ type: 'goal' as const, minute: 107, teamId: played.schedule[43].matches[0].awayTeamId, playerId: 'scorer', assistPlayerId: null }] };
    const awayWins = closeLeagueRound({ ...league, schedule: [...league.schedule.slice(0, 43), { ...played.schedule[43], matches: [extraGoal, played.schedule[43].matches[1]] }] }, 44, seed);
    expect(awayWins.schedule[43].matches[0].winnerTeamId).toBe(extraGoal.awayTeamId);
  });

  it('preserva a Espanha legada como uma divisão e reconstrói um save espanhol no meio dos playoffs', () => {
    const old = manage(createInternationalCareer(42, ['ESP-1'], undefined, { legacySpain: true }), 'ESP-1');
    const restoredOld = reload(old);
    expect(restoredOld.settings?.spainYear).toBeUndefined();
    expect(getLeague(restoredOld, 'ESP-2')).toBeUndefined();
    const initial = manage(createInternationalCareer(42, ['ESP-2']), 'ESP-2');
    const day = initial.league.phases!.dates![initial.league.phases!.groupRounds + 1];
    const current = advanceCalendar(initial, day, true);
    const saved = reload(current);
    expect(saved.league.schedule).toEqual(current.league.schedule);
    expect(saved.league.phases).toEqual(current.league.phases);
    expect(getLeague(saved, 'ESP-3').phases!.groups).toEqual(getLeague(initial, 'ESP-3').phases!.groups);
    expect(getLeague(saved, spanishReserveId).teams).toEqual(getLeague(current, spanishReserveId).teams);
    expect(worldTeams(saved).filter(({ parentClubId }) => parentClubId)).toHaveLength(6);
  }, 45_000);

  it('negocia entre países e mantém o calendário espanhol ao virar o ano brasileiro e trocar de clube', () => {
    let career = manage(createInternationalCareer(67, ['BR-A', 'ESP-3']), 'BR-A');
    const team = ownTeam(career);
    const seller = getLeague(career, 'ESP-3').teams.find((club) => club.squad.some((player) => canSell(club, player)))!;
    const player = seller.squad.find((candidate) => canSell(seller, candidate))!;
    career = replaceTeams(career, [{ ...team, budget: 30_000_000 }]);
    career = buyPlayer(career, player.id, askingPrice(player), signingInterest(player, team, seller).salary, 3, 1);
    expect(career.systems.transfers.at(-1)).toMatchObject({ fromId: seller.id, toId: team.id });
    career = advanceCalendar(career, undefined, true);
    expect(seasonComplete(career)).toBe(true);
    const spanish = getLeague(career, 'ESP-3');
    const young = spanish.teams.flatMap(({ squad }) => squad).find(({ age }) => age < 20)!;
    const played = spanish.schedule.filter(({ matches }) => matches.every(({ status }) => status === 'finished'));
    expect(played.length).toBeGreaterThan(12);
    expect(played.length).toBeLessThan(38);
    const january = reload(nextSeason(career));
    expect(january.settings!.spainYear).toBe(2027);
    const continued = getLeague(january, 'ESP-3');
    expect(worldTeams(january).flatMap(({ squad }) => squad).find(({ id }) => id === young.id)?.age).toBe(young.age);
    expect(continued.schedule.slice(0, played.length).map(({ matches }) => matches)).toEqual(played.map(({ matches }) => matches));
    expect(iso(careerDate(january.settings!, 2, continued.schedule[0].day!))).toBe('2027-08-23');
    const june = advanceCalendar(january, 181, true);
    const eligible = setCoach(june, { ...coachOf(june), reputation: 95, integrity: 100 });
    const offer = availableJobs(eligible).find(({ countryId }) => countryId === 'ESP')!;
    const moved = reload(takeJob(eligible, offer.id));
    expect(ownTeam(moved).countryId).toBe('ESP');
    expect(moved.settings).toEqual(eligible.settings);
    expect(moved.systems.transfers.some(({ playerId }) => playerId === player.id)).toBe(true);
    const july = reload(advanceCalendar(moved, 190, true));
    expect(july.settings!.spainYear).toBe(2028);
    expect(july.systems.calendarHistory!.filter(({ startYear }) => startYear === 2027)).toHaveLength(3);
    expect(july.systems.clubHistory.filter(({ startYear, leagueTitle }) => startYear === 2027 && leagueTitle)).toHaveLength(4);
    expect(worldTeams(july).flatMap(({ squad }) => squad).find(({ id }) => id === young.id)?.age).toBe(young.age + 1);
    expect(iso(careerDate(july.settings!, 2, getLeague(july, 'ESP-1').schedule[0].day!))).toBe('2028-08-15');
  }, 60_000);

  it('simula dez edições completas com os mesmos clubes, retornos e 20/22/40 vagas', () => {
    let career = manage(createInternationalCareer(2027, ['ESP-3']), 'ESP-3');
    const spanishIds = (value: Career) => worldTeams(value).filter(({ countryId }) => countryId === 'ESP').map(({ id }) => id).sort();
    const ids = spanishIds(career);
    const dropped = new Set<string>();
    const returned = new Set<string>();
    const promotedFromReserves = new Set<string>();
    for (let index = 0; index < 10; index++) {
      const lastDay = careerSeasonEnd(career.settings!, career.season);
      const complete = advanceCalendar(career, lastDay, true);
      const third = getLeague(complete, 'ESP-3');
      expect(seasonComplete(complete)).toBe(true);
      expect(complete.systems.competitionAwards!.find((award) => award.id === 'ESP-3' && award.season === career.season)?.groupResults).toHaveLength(2);
      for (const id of relegatedClubs(third)) dropped.add(id);
      const reserves = new Set(getLeague(complete, spanishReserveId).teams.map(({ id }) => id));
      career = nextSeason(complete, true);
      const nextThird = getLeague(career, 'ESP-3');
      const newcomers = nextThird.teams.filter(({ id }) => reserves.has(id));
      expect(newcomers).toHaveLength(10);
      for (const { id } of newcomers) { promotedFromReserves.add(id); if (dropped.has(id)) returned.add(id); }
      expect(spanishIds(career)).toEqual(ids);
      expect(spanishLeagueIds.map((id) => getLeague(career, id).teams.length)).toEqual([20, 22, 40]);
      expect(nextThird.phases!.groups.map(({ teamIds }) => teamIds.length)).toEqual([20, 20]);
      const clubs = new Map(worldTeams(career).map((club) => [club.id, club]));
      for (const club of clubs.values()) if (club.parentClubId && club.division < 4) expect(clubs.get(club.parentClubId)!.division).toBeLessThan(club.division);
      const playerIds = [...Array.from(clubs.values()).flatMap(({ squad }) => squad), ...career.freeAgents].map(({ id }) => id);
      expect(new Set(playerIds).size).toBe(playerIds.length);
    }
    expect(promotedFromReserves.size).toBeGreaterThan(20);
    expect(returned.size).toBeGreaterThan(0);
    expect(reload(career).settings?.spainYear).toBe(2037);
  }, 180_000);
});
