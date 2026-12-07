import type { League, Team } from '../models';
import { calculateStandings, generateSchedule } from '../league';
import { generateTeam } from '../generators/team';
import { createCareer } from './career';
import type { Career } from './career';
import { createSystems } from './bootstrap';
import { arrangeDivisions, allWorldLeagues, worldLeagues } from './world';
import { countryOf, defaultStartDate, leagueCatalog, leagueDay, leagueDefinition } from './leagueCatalog';
import type { LeagueDefinition } from './leagueCatalog';
import { importedTeam } from './imported';
import { validateSimulation } from '../../data/catalog';
import type { CatalogClub, CatalogSnapshot } from '../../data/catalog';
import { editionCatalogErrors, editionDatabaseVersion } from '../../data/editionCatalog';
import type { EditionManifest } from '../../data/editionCatalog';

const clubNames = ['Horizonte', 'Estrela', 'União', 'Aurora', 'Atlético', 'Ferroviário', 'Esportivo', 'Marítimo', 'Esperança', 'Olimpo', 'Vale', 'Vitória', 'Pioneiro', 'Riviera'];

export interface InternationalCatalog extends Omit<CatalogSnapshot, 'seasons'> {
  leagues: { leagueId: string; year: number; clubs: CatalogClub[] }[];
  edition?: EditionManifest;
}

function indexCatalog(catalog: InternationalCatalog) {
  validateSimulation(catalog.simulation);
  const seasons = new Map(catalog.leagues.map((entry) => [entry.leagueId, entry]));
  const clubs = catalog.leagues.flatMap((entry) => entry.clubs);
  if (seasons.size !== catalog.leagues.length || new Set(clubs.map((club) => club.id)).size !== clubs.length) throw new Error('O catálogo repete clubes ou campeonatos.');
  const memberships = new Map<string, string[]>();
  for (const entry of catalog.leagues) {
    const definition = leagueDefinition(entry.leagueId);
    if (!definition || entry.clubs.length > definition.participants || !Number.isInteger(entry.year) || entry.year < 1900 || entry.year > 2200) throw new Error('Edição do catálogo internacional inválida.');
    for (const club of entry.clubs) for (const player of club.players) memberships.set(player.id, [...(memberships.get(player.id) ?? []), club.id]);
  }
  if ([...memberships].some(([id, teams]) => teams.length > 1 && (new Set(teams).size !== teams.length || !teams.includes(catalog.assignments[id])))) {
    throw new Error('Resolva os vínculos duplicados de jogadores do catálogo.');
  }
  return seasons;
}

export function competitionSchedule(definition: LeagueDefinition, teams: Team[]) {
  return generateSchedule(teams.map((team) => team.id), definition.legs).map((round) => ({ ...round, day: leagueDay(definition, round.round) }));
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

export function configuredLeague(definition: LeagueDefinition, clubs: Team[], active: readonly string[], seed: number): League {
  const teams = clubs.map((team) => ({ ...team, countryId: definition.country, leagueId: definition.id, division: definition.division }));
  const league: League = { id: definition.id, competitionId: definition.id, name: definition.name, teams,
    schedule: active.includes(definition.id) ? competitionSchedule(definition, teams) : [], standings: [], rules: configuredRules(definition, active) };
  if (league.schedule.length) league.standings = calculateStandings(league, seed);
  return league;
}

export function createInternationalCareer(seed: number, selected: readonly string[], catalog?: InternationalCatalog): Career {
  const activeLeagueIds = leagueCatalog.filter((league) => selected.includes(league.id)).map(({ id }) => id);
  if (!activeLeagueIds.length || activeLeagueIds.length !== new Set(selected).size) throw new Error('Selecione pelo menos uma liga válida.');
  const edition = catalog?.edition;
  if (edition) {
    const errors = editionCatalogErrors(catalog);
    if (errors.length) throw new Error(`Catálogo ${edition.name} inválido. ${errors[0]}`);
  }
  const initialSeed = edition?.initialSeed ?? seed;
  const base = createCareer(initialSeed, true);
  const domestic = worldLeagues(base);
  const catalogLeagues = catalog && indexCatalog(catalog);
  const leagues = leagueCatalog.map((definition, index) => {
    const baseTeams = definition.country === 'BR' ? domestic.find((league) => league.teams[0].division === definition.division)!.teams : foreignClubs(definition, initialSeed, index);
    const entry = catalogLeagues?.get(definition.id);
    const teams = catalog && entry ? baseTeams.map((team, slot) => entry.clubs[slot]
      ? importedTeam(entry.clubs[slot], team, catalog, initialSeed, catalog.simulation, entry.year, edition?.referenceDate) : team) : baseTeams;
    return configuredLeague(definition, teams, activeLeagueIds, seed);
  });
  const career: Career = { ...base, ...arrangeDivisions(leagues, leagues.find((league) => activeLeagueIds.includes(league.id))!), seed,
    settings: { activeLeagueIds, startDate: defaultStartDate, databaseVersion: edition ? editionDatabaseVersion : 1, day: 0 } };
  if (edition && catalog) {
    career.freeAgents = [];
    career.source = {
      id: catalog.id, snapshotId: catalog.id, createdAt: catalog.createdAt,
      providers: [...new Set(catalog.leagues.flatMap(({ clubs }) => clubs.map(({ provider }) => provider)))],
      seasons: leagues.map((league) => ({ leagueId: league.id, name: league.name, year: catalogLeagues!.get(league.id)!.year, division: league.teams[0].division })),
      simulation: { ...catalog.simulation }, importedClubs: edition.clubCount, fictionalClubs: 0, edition: structuredClone(edition),
    };
  }
  return { ...career, systems: createSystems(career) };
}

export function renewConfiguredLeagues(career: Career, clubs: Team[], seed: number) {
  const moved = new Map<string, string>();
  const leagues = allWorldLeagues(career);
  for (const upper of leagues) {
    const definition = leagueDefinition(upper.competitionId)!;
    const lower = leagues.find((item) => {
      const next = leagueDefinition(item.competitionId)!;
      return next.country === definition.country && next.division === definition.division + 1;
    });
    const count = Math.min(upper.rules.relegationSpots, lower?.rules.promotionSpots ?? 0);
    if (!lower || !count) continue;
    for (const row of upper.standings.slice(-count)) moved.set(row.teamId, lower.id);
    for (const row of lower.standings.slice(0, count)) moved.set(row.teamId, upper.id);
  }
  return leagues.map((league) => configuredLeague(leagueDefinition(league.competitionId)!,
    clubs.filter((team) => (moved.get(team.id) ?? team.leagueId) === league.id), career.settings!.activeLeagueIds, seed));
}
