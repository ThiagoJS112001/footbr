import type { League, Team } from '../models';
import { calculateStandings, generateSchedule } from '../league';
import { generateTeam } from '../generators/team';
import { createCareer } from './career';
import type { Career } from './career';
import { createSystems } from './bootstrap';
import { arrangeDivisions, allWorldLeagues, worldLeagues } from './world';
import { competitionYear, countryOf, currentPyramidVersion, defaultStartDate, isSpanishLeague, leagueCatalog, leagueDay, leagueDefinition, leagueForSeason,
  legacyLeagueCatalog, playableLeagueCatalog, pyramidFirstYear, pyramidStartDate, regionalLeagueId, spanishLeagueDefinition, spanishLeagueIds,
  spanishReserveId, spanishSeasonOffset, spanishStartDate } from './leagueCatalog';
import type { CareerSettings, LeagueDefinition, PyramidVersion } from './leagueCatalog';
import { importedTeam } from './imported';
import { validateSimulation } from '../../data/catalog';
import type { CatalogClub, CatalogSnapshot } from '../../data/catalog';
import { editionCatalogErrors, editionDatabaseVersion } from '../../data/editionCatalog';
import type { EditionManifest } from '../../data/editionCatalog';
import { localClubEconomy, provisionalBrazilClub, provisionalGeography, qualifySerieD, regionalLeague } from './brazil';
import { groupStandings, leagueComplete, promotedClubs, relegatedClubs, setupLeaguePhases, spanishPhase } from '../league/phases';
import { pyramidDates } from './pyramidCalendar';
import { initialSpanishReserves, spanishClub, spanishMembership, spanishReserves } from './spain';

const clubNames = ['Horizonte', 'Estrela', 'União', 'Aurora', 'Atlético', 'Ferroviário', 'Esportivo', 'Marítimo', 'Esperança', 'Olimpo', 'Vale', 'Vitória', 'Pioneiro', 'Riviera'];

export interface InternationalCatalog extends Omit<CatalogSnapshot, 'seasons'> {
  leagues: { leagueId: string; year: number; clubs: CatalogClub[] }[];
  edition?: EditionManifest;
}

function indexCatalog(catalog: InternationalCatalog, year?: number) {
  validateSimulation(catalog.simulation);
  const seasons = new Map(catalog.leagues.map((entry) => [entry.leagueId, entry]));
  const clubs = catalog.leagues.flatMap((entry) => entry.clubs);
  if (seasons.size !== catalog.leagues.length || new Set(clubs.map((club) => club.id)).size !== clubs.length) throw new Error('O catálogo repete clubes ou campeonatos.');
  const memberships = new Map<string, string[]>();
  for (const entry of catalog.leagues) {
    const definition = leagueDefinition(entry.leagueId);
    const capacity = entry.leagueId === regionalLeagueId ? catalog.edition?.regionalClubCount
      : definition && leagueForSeason(definition, year).participants;
    if (capacity === undefined || entry.clubs.length > capacity
      || !Number.isInteger(entry.year) || entry.year < 1900 || entry.year > 2200) throw new Error('Edição do catálogo internacional inválida.');
    for (const club of entry.clubs) for (const player of club.players) memberships.set(player.id, [...(memberships.get(player.id) ?? []), club.id]);
  }
  if ([...memberships].some(([id, teams]) => teams.length > 1 && (new Set(teams).size !== teams.length || !teams.includes(catalog.assignments[id])))) {
    throw new Error('Resolva os vínculos duplicados de jogadores do catálogo.');
  }
  return seasons;
}

export function competitionSchedule(definition: LeagueDefinition, teams: Team[], year?: number) {
  const schedule = generateSchedule(teams.map((team) => team.id), definition.legs);
  const pause = year === 2027 ? [174, 205] as const : undefined;
  const dates = year && (definition.id === 'BR-A' ? pyramidDates(schedule.length, 26, 334, pause)
    : definition.id === 'BR-B' ? pyramidDates(schedule.length, 78, 322, pause)
    : definition.id === 'ARG-1' ? pyramidDates(schedule.length, 125, 345, undefined, true) : undefined);
  return schedule.map((round, i) => ({ ...round, day: dates ? dates[i] : leagueDay(definition, round.round) }));
}

function foreignClubs(definition: LeagueDefinition, seed: number, index: number): Team[] {
  const cities = definition.cities!;
  return Array.from({ length: definition.participants }, (_, slot) => {
    const team = generateTeam((seed ^ Math.imul(index * 100 + slot + 1, 0x9e3779b9)) >>> 0, definition.strength - 18 + (slot * 19 % 36));
    const id = `club-${definition.id}-${slot + 1}`;
    const city = cities[slot % cities.length];
    const name = `${city} ${clubNames[(slot + Math.floor(slot / cities.length) * 5) % clubNames.length]}`;
    return { ...team, id, name, city, budget: Math.round(team.budget * definition.cash), squad: team.squad.map((player, number) => ({
      ...player, id: `${id}-player-${number + 1}`, currentTeamId: id, nationality: number % 5 ? countryOf(definition.country).name : player.nationality,
      potential: Math.min(94, Math.max(player.overall, player.overall + (player.age <= 23 ? 12 : 4))),
    })) };
  });
}

export function configuredRules(definition: LeagueDefinition, active: readonly string[]): League['rules'] {
  const playable = active.includes(definition.id);
  const neighborIsActive = (delta: number) => leagueCatalog.some((item) => item.country === definition.country
    && item.division === definition.division + delta && active.includes(item.id));
  return {
    promotionSpots: playable && neighborIsActive(-1) ? definition.promotionSpots ?? 0 : 0,
    relegationSpots: playable && neighborIsActive(1) ? definition.relegationSpots ?? 0 : 0,
    qualificationSpots: playable ? definition.continentalSpots : 0,
    tiebreaks: definition.tiebreaks,
  };
}

export function configuredLeague(definition: LeagueDefinition, clubs: Team[], active: readonly string[], seed: number,
  year?: number, version: PyramidVersion = currentPyramidVersion, spain?: { year: number; offset: number }): League {
  if (clubs.length !== definition.participants || new Set(clubs.map(({ id }) => id)).size !== clubs.length) {
    throw new Error(`${definition.name}: participantes inválidos.`);
  }
  const teams = clubs.map((team) => ({ ...team, countryId: definition.country, leagueId: definition.id, division: definition.division }));
  const league: League = { id: definition.id, competitionId: definition.id, name: definition.name, teams,
    schedule: [], standings: [], rules: configuredRules(definition, active) };
  if (spain && isSpanishLeague(definition.id)) {
    league.rules.promotionSpots = definition.promotionSpots ?? 0;
    league.rules.relegationSpots = definition.relegationSpots ?? 0;
  }
  if (year && version === 2 && definition.id === 'BR-A') league.rules.tableTiebreak = 'head-to-head-points';
  if (year && version === 2 && definition.id === 'BR-B') league.rules.tableTiebreak = 'head-to-head-goals';
  if (!active.includes(definition.id)) return league;
  const prepared = year || spain ? setupLeaguePhases(league, definition, year ?? spain!.year, version, spain) : league;
  if (!prepared.phases) prepared.schedule = competitionSchedule(definition, teams, year);
  prepared.standings = spanishPhase(prepared)?.groups.length === 2
    ? prepared.phases!.groups.flatMap((group) => groupStandings(prepared, group, seed)) : calculateStandings(prepared, seed);
  return prepared;
}

export function createInternationalCareer(seed: number, selected: readonly string[], catalog?: InternationalCatalog,
  options: { legacySpain?: true } = {}): Career {
  const expandedSpain = !options.legacySpain && selected.some(isSpanishLeague);
  const pyramid = !!catalog?.edition || selected.includes('BR-D');
  const baseDefinitions = pyramid ? leagueCatalog : legacyLeagueCatalog;
  const definitions = expandedSpain ? [...baseDefinitions, ...playableLeagueCatalog.filter(({ id }) => id === 'ESP-2' || id === 'ESP-3')] : baseDefinitions;
  const year = pyramid ? pyramidFirstYear : undefined;
  if (!selected.length || selected.some((id) => !definitions.some((league) => league.id === id))) throw new Error('Selecione pelo menos uma liga válida.');
  const activeLeagueIds = definitions.filter((league) => selected.includes(league.id) || expandedSpain && isSpanishLeague(league.id)).map(({ id }) => id);
  const edition = catalog?.edition;
  if (edition) {
    const errors = editionCatalogErrors(catalog);
    if (errors.length) throw new Error(`Catálogo ${edition.name} inválido. ${errors[0]}`);
  }
  const initialSeed = edition?.initialSeed ?? seed;
  const base = createCareer(initialSeed, true);
  const domestic = worldLeagues(base);
  const catalogLeagues = catalog && indexCatalog(catalog, year);
  const settings: CareerSettings = { activeLeagueIds, startDate: expandedSpain
    ? activeLeagueIds.every(isSpanishLeague) ? spanishStartDate : pyramidStartDate : pyramid ? pyramidStartDate : defaultStartDate,
    databaseVersion: edition ? editionDatabaseVersion : 1, day: 0,
    ...(pyramid ? { pyramidVersion: currentPyramidVersion } : {}), ...(expandedSpain ? { spainYear: pyramidFirstYear } : {}) };
  const spain = expandedSpain ? { year: settings.spainYear!, offset: spanishSeasonOffset(settings, 1) } : undefined;
  const spanishTeams = new Map<string, Team[]>();
  const leagues = definitions.map((entryDefinition, index) => {
    const definition = (spain && spanishLeagueDefinition(entryDefinition.id, spain.year)) || leagueForSeason(entryDefinition, year);
    const oldDomestic = domestic.find((league) => league.teams[0].division === definition.division)?.teams ?? [];
    const baseTeams = definition.country === 'BR' ? Array.from({ length: definition.participants }, (_, slot) => {
      const existing = oldDomestic[slot];
      if (existing) return pyramid ? provisionalGeography(existing, slot + definition.division * 7) : existing;
      return provisionalBrazilClub(`club-${definition.id}-${slot + 1}`, slot, (initialSeed ^ definition.division * 65537) >>> 0, definition.strength - 8);
    }) : spain && definition.division > 1 && definition.country === 'ESP'
      ? Array.from({ length: definition.participants }, (_, slot) => {
        const parents = definition.division === 2 ? spanishTeams.get('ESP-1')! : [...spanishTeams.get('ESP-1')!.slice(2), ...spanishTeams.get('ESP-2')!.slice(2)];
        const parent = definition.division === 2 ? (slot < 2 ? parents[slot] : undefined)
          : slot < 4 ? parents[[0, 1, 18, 19][slot]] : undefined;
        return spanishClub(`club-${definition.id}-${slot + 1}`, slot, definition.division, initialSeed, parent);
      }) : foreignClubs(definition, initialSeed, index);
    const entry = catalogLeagues?.get(definition.id);
    const teams = catalog && entry ? baseTeams.map((team, slot) => entry.clubs[slot]
      ? importedTeam(entry.clubs[slot], team, catalog, initialSeed, catalog.simulation, entry.year, edition?.referenceDate) : team) : baseTeams;
    const adjusted = spain && definition.id === 'ESP-1' ? teams.map((team, slot) => spanishClub(team.id, slot, 1, initialSeed, undefined, team)) : teams;
    if (spain && isSpanishLeague(definition.id)) spanishTeams.set(definition.id, adjusted);
    return configuredLeague(definition, definition.id === 'BR-D' ? adjusted.map(localClubEconomy) : adjusted, activeLeagueIds, seed, year, undefined, spain);
  });
  if (spain) leagues.push(spanishReserves(Array.from({ length: initialSpanishReserves }, (_, slot) =>
    spanishClub(`club-${spanishReserveId}-${slot + 1}`, slot, 4, initialSeed))));
  if (pyramid) {
    const regional = catalogLeagues?.get(regionalLeagueId);
    const reserves = Array.from({ length: regional?.clubs.length ?? 54 }, (_, slot) => {
      const base = provisionalBrazilClub(`club-BR-REGIONAL-${slot + 1}`, slot, (initialSeed ^ 0x7a71) >>> 0, 18);
      const club = regional && catalog ? importedTeam(regional.clubs[slot], base, catalog, initialSeed, catalog.simulation,
        regional.year, edition?.referenceDate) : base;
      return localClubEconomy(club);
    });
    leagues.push(regionalLeague(reserves));
  }
  const career: Career = { ...base, ...arrangeDivisions(leagues, leagues.find((league) => activeLeagueIds.includes(league.id))!), seed,
    settings };
  if (edition && catalog) {
    career.freeAgents = [];
    career.source = {
      id: catalog.id, snapshotId: catalog.id, createdAt: catalog.createdAt,
      providers: [...new Set(catalog.leagues.flatMap(({ clubs }) => clubs.map(({ provider }) => provider)))],
      seasons: leagues.filter((league) => catalogLeagues!.has(league.id) && league.id !== regionalLeagueId).map((league) => ({
        leagueId: league.id, name: leagueDefinition(league.id)!.name, year: catalogLeagues!.get(league.id)!.year, division: league.teams[0].division,
      })),
      simulation: { ...catalog.simulation }, importedClubs: edition.clubCount, fictionalClubs: expandedSpain ? leagues
        .filter(({ id }) => id === 'ESP-2' || id === 'ESP-3' || id === spanishReserveId).reduce((sum, league) => sum + league.teams.length, 0) : 0,
      edition: structuredClone(edition),
    };
  }
  return { ...career, systems: createSystems(career) };
}

export function renewConfiguredLeagues(career: Career, clubs: Team[], seed: number) {
  const settings = career.settings!;
  const year = competitionYear(settings, career.season + 1);
  const moved = new Map<string, string>();
  const all = allWorldLeagues(career);
  const spanish = (id: string) => settings.spainYear !== undefined && (isSpanishLeague(id) || id === spanishReserveId);
  const leagues = all.filter(({ id }) => id !== regionalLeagueId && !spanish(id));
  const ids = new Set(clubs.map(({ id }) => id));
  const originalIds = allWorldLeagues(career).flatMap(({ teams }) => teams.map(({ id }) => id));
  if (ids.size !== clubs.length || originalIds.length !== ids.size || new Set(originalIds).size !== ids.size
    || originalIds.some((id) => !ids.has(id))) {
    throw new Error('A virada de temporada precisa preservar todos os clubes do universo.');
  }
  const registerMove = (clubIds: string[], expected: number, from: League, to: League) => {
    const members = new Set(from.teams.map(({ id }) => id));
    if (!leagueComplete(from) || clubIds.length !== expected || new Set(clubIds).size !== expected
      || clubIds.some((id) => !members.has(id) || moved.has(id))) {
      throw new Error(`Acessos ou rebaixamentos inconsistentes na ${from.name}.`);
    }
    for (const id of clubIds) moved.set(id, to.id);
  };
  for (const upper of leagues) {
    const definition = leagueDefinition(upper.competitionId)!;
    const lower = leagues.find((item) => {
      const next = leagueDefinition(item.competitionId)!;
      return next.country === definition.country && next.division === definition.division + 1;
    });
    if (!lower || !upper.rules.relegationSpots || !lower.rules.promotionSpots) continue;
    registerMove(relegatedClubs(upper), upper.rules.relegationSpots, upper, lower);
    registerMove(promotedClubs(lower), lower.rules.promotionSpots, lower, upper);
  }
  const membership = (team: Team) => moved.get(team.id) ?? team.leagueId;
  if (year && (!settings.activeLeagueIds.includes('BR-C') || !settings.activeLeagueIds.includes('BR-D'))) {
    const definition = leagueDefinition('BR-C')!;
    const growth = leagueForSeason(definition, year).participants - leagueForSeason(definition, year - 1).participants;
    const reserves = clubs.filter((team) => team.leagueId === regionalLeagueId)
      .sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id));
    for (const team of reserves.slice(0, Math.max(0, growth))) moved.set(team.id, 'BR-C');
  }
  if (year && settings.activeLeagueIds.includes('BR-D')) {
    const previous = leagues.find((league) => league.id === 'BR-D')!;
    const eligible = clubs.filter((team) => membership(team) === 'BR-D' || membership(team) === regionalLeagueId);
    const inherited = eligible.filter((team) => team.leagueId === 'BR-C').map(({ id }) => id);
    const winners = new Set((career.systems.stateCups ?? []).flatMap((cup) => cup.championId ? [cup.championId] : []));
    const participants = qualifySerieD(eligible, [...inherited, ...(previous.phases?.guaranteed ?? [])], previous, winners,
      year, leagueForSeason(leagueDefinition('BR-D')!, year).participants);
    for (const team of eligible) moved.set(team.id, regionalLeagueId);
    for (const { id } of participants) moved.set(id, 'BR-D');
  }
  const renewed = leagues.map((league) => {
    const definition = leagueForSeason(leagueDefinition(league.competitionId)!, year);
    const members = clubs.filter((team) => membership(team) === league.id);
    if (members.length !== definition.participants) throw new Error(`${definition.name}: quantidade de participantes inconsistente.`);
    return configuredLeague(definition, members, settings.activeLeagueIds, seed, year, settings.pyramidVersion);
  });
  if (year) renewed.push(regionalLeague(clubs.filter((team) => membership(team) === regionalLeagueId)));
  if (settings.spainYear !== undefined) {
    if (settings.startDate === spanishStartDate) renewed.push(...renewSpanishLeagues(career, clubs, settings.spainYear + 1, career.season + 1));
    else {
      const shift = spanishSeasonOffset(settings, career.season + 1) - spanishSeasonOffset(settings, career.season);
      const teams = new Map(clubs.map((club) => [club.id, club]));
      renewed.push(...all.filter(({ id }) => spanish(id)).map((league) => ({ ...league,
        teams: league.teams.map(({ id }) => teams.get(id)!),
        schedule: league.schedule.map((round) => ({ ...round, day: round.day! + shift })),
        phases: league.phases && { ...league.phases, dates: league.phases.dates?.map((day) => day + shift) },
      })));
    }
  }
  const renewedIds = new Set(renewed.flatMap(({ teams }) => teams.map(({ id }) => id)));
  if (renewedIds.size !== ids.size || renewed.reduce((count, league) => count + league.teams.length, 0) !== ids.size) {
    throw new Error('Divisões inconsistentes após a virada de temporada.');
  }
  return renewed;
}

export function renewSpanishLeagues(career: Career, teams: Team[], year: number, season: number): League[] {
  const settings = career.settings!;
  const seed = (career.seed ^ Math.imul(year - pyramidFirstYear, 0x9e3779b9)) >>> 0;
  const tier = spanishMembership(allWorldLeagues(career), teams, year, seed);
  const spain = { year, offset: spanishSeasonOffset(settings, season, year) };
  return [...spanishLeagueIds.map((id, index) => configuredLeague(spanishLeagueDefinition(id, year)!,
    teams.filter((team) => tier.get(team.id) === index + 1).map(resetSpanishDiscipline), settings.activeLeagueIds, seed, undefined, undefined, spain)),
  spanishReserves(teams.filter((team) => tier.get(team.id) === 4).map(resetSpanishDiscipline))];
}

function resetSpanishDiscipline(team: Team): Team {
  return { ...team, squad: team.squad.map((player) => ({ ...player, discipline: { yellowCards: 0, suspendedMatches: 0 } })) };
}
