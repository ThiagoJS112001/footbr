import type { League, Team } from '../models';
import { calculateStandings, generateSchedule } from '../league';
import { generateTeam } from '../generators/team';
import { createCareer } from './career';
import type { Career } from './career';
import { createSystems } from './bootstrap';
import { arrangeDivisions, allWorldLeagues, worldLeagues } from './world';
import { competitionYear, countryOf, currentPyramidVersion, defaultStartDate, leagueCatalog, leagueDay, leagueDefinition, leagueForSeason,
  legacyLeagueCatalog, pyramidFirstYear, pyramidStartDate, regionalLeagueId } from './leagueCatalog';
import type { LeagueDefinition, PyramidVersion } from './leagueCatalog';
import { importedTeam } from './imported';
import { validateSimulation } from '../../data/catalog';
import type { CatalogClub, CatalogSnapshot } from '../../data/catalog';
import { editionCatalogErrors, editionDatabaseVersion } from '../../data/editionCatalog';
import type { EditionManifest } from '../../data/editionCatalog';
import { localClubEconomy, provisionalBrazilClub, provisionalGeography, qualifySerieD, regionalLeague } from './brazil';
import { leagueComplete, promotedClubs, relegatedClubs, setupLeaguePhases } from '../league/phases';
import { pyramidDates } from './pyramidCalendar';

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
  year?: number, version: PyramidVersion = currentPyramidVersion): League {
  if (clubs.length !== definition.participants || new Set(clubs.map(({ id }) => id)).size !== clubs.length) {
    throw new Error(`${definition.name}: participantes inválidos.`);
  }
  const teams = clubs.map((team) => ({ ...team, countryId: definition.country, leagueId: definition.id, division: definition.division }));
  const league: League = { id: definition.id, competitionId: definition.id, name: definition.name, teams,
    schedule: [], standings: [], rules: configuredRules(definition, active) };
  if (year && version === 2 && definition.id === 'BR-A') league.rules.tableTiebreak = 'head-to-head-points';
  if (year && version === 2 && definition.id === 'BR-B') league.rules.tableTiebreak = 'head-to-head-goals';
  if (!active.includes(definition.id)) return league;
  const prepared = year ? setupLeaguePhases(league, definition, year, version) : league;
  if (!prepared.phases) prepared.schedule = competitionSchedule(definition, teams, year);
  prepared.standings = calculateStandings(prepared, seed);
  return prepared;
}

export function createInternationalCareer(seed: number, selected: readonly string[], catalog?: InternationalCatalog): Career {
  const pyramid = !!catalog?.edition || selected.includes('BR-D');
  const definitions = pyramid ? leagueCatalog : legacyLeagueCatalog;
  const year = pyramid ? pyramidFirstYear : undefined;
  const activeLeagueIds = definitions.filter((league) => selected.includes(league.id)).map(({ id }) => id);
  if (!activeLeagueIds.length || activeLeagueIds.length !== new Set(selected).size) throw new Error('Selecione pelo menos uma liga válida.');
  const edition = catalog?.edition;
  if (edition) {
    const errors = editionCatalogErrors(catalog);
    if (errors.length) throw new Error(`Catálogo ${edition.name} inválido. ${errors[0]}`);
  }
  const initialSeed = edition?.initialSeed ?? seed;
  const base = createCareer(initialSeed, true);
  const domestic = worldLeagues(base);
  const catalogLeagues = catalog && indexCatalog(catalog, year);
  const leagues = definitions.map((entryDefinition, index) => {
    const definition = leagueForSeason(entryDefinition, year);
    const oldDomestic = domestic.find((league) => league.teams[0].division === definition.division)?.teams ?? [];
    const baseTeams = definition.country === 'BR' ? Array.from({ length: definition.participants }, (_, slot) => {
      const existing = oldDomestic[slot];
      if (existing) return pyramid ? provisionalGeography(existing, slot + definition.division * 7) : existing;
      return provisionalBrazilClub(`club-${definition.id}-${slot + 1}`, slot, (initialSeed ^ definition.division * 65537) >>> 0, definition.strength - 8);
    }) : foreignClubs(definition, initialSeed, index);
    const entry = catalogLeagues?.get(definition.id);
    const teams = catalog && entry ? baseTeams.map((team, slot) => entry.clubs[slot]
      ? importedTeam(entry.clubs[slot], team, catalog, initialSeed, catalog.simulation, entry.year, edition?.referenceDate) : team) : baseTeams;
    return configuredLeague(definition, definition.id === 'BR-D' ? teams.map(localClubEconomy) : teams, activeLeagueIds, seed, year);
  });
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
    settings: { activeLeagueIds, startDate: pyramid ? pyramidStartDate : defaultStartDate,
      databaseVersion: edition ? editionDatabaseVersion : 1, day: 0, ...(pyramid ? { pyramidVersion: currentPyramidVersion } : {}) } };
  if (edition && catalog) {
    career.freeAgents = [];
    career.source = {
      id: catalog.id, snapshotId: catalog.id, createdAt: catalog.createdAt,
      providers: [...new Set(catalog.leagues.flatMap(({ clubs }) => clubs.map(({ provider }) => provider)))],
      seasons: leagues.filter((league) => league.id !== regionalLeagueId).map((league) => ({
        leagueId: league.id, name: league.name, year: catalogLeagues!.get(league.id)!.year, division: league.teams[0].division,
      })),
      simulation: { ...catalog.simulation }, importedClubs: edition.clubCount, fictionalClubs: 0, edition: structuredClone(edition),
    };
  }
  return { ...career, systems: createSystems(career) };
}

export function renewConfiguredLeagues(career: Career, clubs: Team[], seed: number) {
  const settings = career.settings!;
  const year = competitionYear(settings, career.season + 1);
  const moved = new Map<string, string>();
  const leagues = allWorldLeagues(career).filter(({ id }) => id !== regionalLeagueId);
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
  const renewedIds = new Set(renewed.flatMap(({ teams }) => teams.map(({ id }) => id)));
  if (renewedIds.size !== ids.size || renewed.reduce((count, league) => count + league.teams.length, 0) !== ids.size) {
    throw new Error('Divisões inconsistentes após a virada de temporada.');
  }
  return renewed;
}
