export const countries = {
  BR: { name: 'Brasil', flag: '🇧🇷' }, ENG: { name: 'Inglaterra', flag: '⚽' },
  ESP: { name: 'Espanha', flag: '🇪🇸' }, ITA: { name: 'Itália', flag: '🇮🇹' },
  GER: { name: 'Alemanha', flag: '🇩🇪' }, FRA: { name: 'França', flag: '🇫🇷' },
  POR: { name: 'Portugal', flag: '🇵🇹' }, ARG: { name: 'Argentina', flag: '🇦🇷' },
} as const;

export type CountryId = keyof typeof countries;
export type Tiebreak = 'wins' | 'goalDifference' | 'goalsFor';
export type TableTiebreak = 'head-to-head-points' | 'head-to-head-goals' | 'cards' | 'rfef';
export type KnockoutTiebreak = 'penalties' | 'ranking';
export type PyramidVersion = 1 | 2;
export interface LeagueDefinition {
  id: string;
  name: string;
  country: CountryId;
  division: number;
  participants: number;
  legs: 1 | 2;
  firstWeek: number;
  lastWeek: number;
  strength: number;
  cash: number;
  sponsor: number;
  prize: number;
  continentalSpots: number;
  promotionSpots?: number;
  relegationSpots?: number;
  tiebreaks: readonly Tiebreak[];
  transferMonths: readonly number[];
  cities?: readonly string[];
}

export const pyramidFirstYear = 2027;
const nationalSizes2027 = { 'BR-A': 20, 'BR-B': 20, 'BR-C': 24, 'BR-D': 96 } as const;
const nationalSizes2028 = { ...nationalSizes2027, 'BR-C': 28 };
const nationalSizesByEdition: Readonly<Record<number, Readonly<Record<keyof typeof nationalSizes2027, number>>>> = {
  2027: nationalSizes2027, 2028: nationalSizes2028,
};
const brazil = { country: 'BR', legs: 2, firstWeek: 22, lastWeek: 50, tiebreaks: ['wins', 'goalDifference', 'goalsFor'], transferMonths: [1, 2, 7, 8] } as const;
const europe = { division: 1, legs: 2, firstWeek: 2, lastWeek: 42, continentalSpots: 0, tiebreaks: ['goalDifference', 'goalsFor', 'wins'], transferMonths: [1, 7, 8] } as const;

export const leagueCatalog: readonly LeagueDefinition[] = [
  { ...brazil, id: 'BR-A', name: 'Série A', division: 1, participants: nationalSizes2027['BR-A'], strength: 70, cash: 1, sponsor: 1, prize: 150_000, continentalSpots: 4, relegationSpots: 4 },
  { ...brazil, id: 'BR-B', name: 'Série B', division: 2, participants: nationalSizes2027['BR-B'], strength: 55, cash: 1, sponsor: 1, prize: 75_000, continentalSpots: 0, promotionSpots: 4, relegationSpots: 4 },
  { ...brazil, id: 'BR-C', name: 'Série C', division: 3, participants: nationalSizes2027['BR-C'], legs: 1, strength: 40, cash: 1, sponsor: 1, prize: 50_000, continentalSpots: 0, promotionSpots: 4, relegationSpots: 2 },
  { ...brazil, id: 'BR-D', name: 'Série D', division: 4, participants: nationalSizes2027['BR-D'], strength: 32, cash: .45, sponsor: .24, prize: 8_000, continentalSpots: 0, promotionSpots: 6 },
  { ...europe, id: 'ENG-1', name: 'Premier League', country: 'ENG', participants: 20, strength: 76, cash: 1.35, sponsor: 1.32, prize: 190_000, cities: ['Londres', 'Manchester', 'Liverpool', 'Leeds', 'Birmingham', 'Newcastle', 'Brighton', 'Nottingham', 'Southampton', 'Bristol'] },
  { ...europe, id: 'ESP-1', name: 'La Liga', country: 'ESP', participants: 20, strength: 73, cash: 1.23, sponsor: 1.22, prize: 172_000, tiebreaks: ['goalDifference', 'goalsFor'], cities: ['Madrid', 'Barcelona', 'Sevilha', 'Valência', 'Bilbao', 'Vigo', 'Santander', 'Granada', 'Málaga', 'Pamplona'] },
  { ...europe, id: 'ITA-1', name: 'Serie A', country: 'ITA', participants: 20, strength: 72, cash: 1.2, sponsor: 1.18, prize: 165_000, cities: ['Roma', 'Milão', 'Turim', 'Nápoles', 'Florença', 'Gênova', 'Bolonha', 'Bérgamo', 'Verona', 'Parma'] },
  { ...europe, id: 'GER-1', name: 'Bundesliga', country: 'GER', participants: 18, firstWeek: 3, lastWeek: 41, strength: 71, cash: 1.2, sponsor: 1.16, prize: 165_000, cities: ['Berlim', 'Munique', 'Dortmund', 'Hamburgo', 'Leipzig', 'Bremen', 'Frankfurt', 'Colônia', 'Stuttgart'] },
  { ...europe, id: 'FRA-1', name: 'Ligue 1', country: 'FRA', participants: 18, strength: 68, cash: 1.12, sponsor: 1.12, prize: 145_000, cities: ['Paris', 'Marselha', 'Lyon', 'Lille', 'Nice', 'Nantes', 'Bordeaux', 'Rennes', 'Estrasburgo'] },
  { ...europe, id: 'POR-1', name: 'Primeira Liga', country: 'POR', participants: 18, lastWeek: 40, strength: 63, cash: 1.02, sponsor: 1.04, prize: 120_000, cities: ['Lisboa', 'Porto', 'Braga', 'Coimbra', 'Faro', 'Aveiro', 'Setúbal', 'Guimarães', 'Funchal'] },
  { id: 'ARG-1', name: 'Primera División', country: 'ARG', division: 1, participants: 28, legs: 1, firstWeek: 23, lastWeek: 49, strength: 65, cash: .95, sponsor: .98, prize: 110_000, continentalSpots: 4, tiebreaks: ['goalDifference', 'goalsFor'], transferMonths: [1, 2, 7, 8], cities: ['Buenos Aires', 'Rosario', 'Córdoba', 'La Plata', 'Santa Fe', 'Mendoza', 'Tucumán', 'Mar del Plata', 'San Juan', 'Salta', 'Junín', 'Tigre', 'Banfield', 'Avellaneda'] },
];

const definitions = new Map(leagueCatalog.map((league) => [league.id, league]));
export const spanishLeagueIds = ['ESP-1', 'ESP-2', 'ESP-3'] as const;
export const spanishReserveId = 'ESP-REGIONAL';
export const isSpanishLeague = (id?: string): id is typeof spanishLeagueIds[number] => spanishLeagueIds.some((value) => value === id);
const spanishDefinitions: readonly LeagueDefinition[] = [
  { ...definitions.get('ESP-1')!, name: 'LaLiga', relegationSpots: 3 },
  { ...europe, id: 'ESP-2', name: 'Segunda División', country: 'ESP', division: 2,
    participants: 22, strength: 59, cash: .75, sponsor: .61, prize: 68_000, promotionSpots: 3, relegationSpots: 4 },
  { ...europe, id: 'ESP-3', name: 'Primera Federación', country: 'ESP', division: 3,
    participants: 40, strength: 49, cash: .42, sponsor: .28, prize: 24_000, promotionSpots: 4, relegationSpots: 10 },
];
const spanishByEdition: Readonly<Partial<Record<number, readonly LeagueDefinition[]>>> = { 2026: spanishDefinitions };
export const spanishLeagueDefinition = (id: string, year: number) =>
  (spanishByEdition[year] ?? spanishDefinitions).find((definition) => definition.id === id);
export const playableLeagueCatalog = leagueCatalog.flatMap((league) => league.id === 'ESP-1' ? spanishDefinitions : [league]);
export const leagueDefinition = (id?: string) => id ? definitions.get(id) ?? spanishDefinitions.find((entry) => entry.id === id) : undefined;
export const legacyLeagueCatalog = leagueCatalog.filter(({ id }) => id !== 'BR-D');
export const regionalLeagueId = 'BR-REGIONAL';
export const pyramidStartDate = '2027-01-01';
export const currentPyramidVersion = 2 satisfies PyramidVersion;

type GroupSeed = readonly [group: number, position: number];
interface SerieCFormat {
  legs: 1 | 2;
  relegationSpots: number;
  groupCount: number;
  groupFormation: 'geographic' | 'sporting';
  tableTiebreak: TableTiebreak;
  provisional?: true;
  laterStages?: {
    groups: readonly (readonly GroupSeed[])[];
    legs: 1 | 2;
    advancePerGroup: number;
    promotionPerGroup: number;
    title: 'two-leg-final' | 'best-group-leader';
    finalTiebreak: KnockoutTiebreak;
  };
}

const serieC2027: SerieCFormat = {
  legs: 1, relegationSpots: 2, groupCount: 1, groupFormation: 'sporting',
  tableTiebreak: 'cards',
  laterStages: {
    groups: [[[0, 0], [0, 3], [0, 4], [0, 7]], [[0, 1], [0, 2], [0, 5], [0, 6]]],
    legs: 2, advancePerGroup: 8, promotionPerGroup: 2, title: 'two-leg-final', finalTiebreak: 'penalties',
  },
};
const serieC2028: SerieCFormat = {
  legs: 2, relegationSpots: 6, groupCount: 2, groupFormation: 'geographic',
  tableTiebreak: 'head-to-head-goals', provisional: true,
  laterStages: {
    ...serieC2027.laterStages!,
    groups: [[[0, 0], [1, 1], [0, 2], [1, 3]], [[1, 0], [0, 1], [1, 2], [0, 3]]],
    advancePerGroup: 4,
  },
};

export function serieCFormat(year: number, version: PyramidVersion): SerieCFormat {
  if (year === pyramidFirstYear) return version === 1 ? { ...serieC2027, tableTiebreak: 'head-to-head-goals' } : serieC2027;
  return version === 1 ? { ...serieC2028, laterStages: undefined } : serieC2028;
}

export const serieBPlayoffs = {
  directSpots: 2, pairings: [[2, 5], [3, 4]], tiebreak: 'ranking',
} as const satisfies { directSpots: number; pairings: readonly (readonly [number, number])[]; tiebreak: KnockoutTiebreak };

export function leagueForSeason(definition: LeagueDefinition, year?: number): LeagueDefinition {
  if (year === undefined) return definition.id === 'BR-C' ? { ...definition, participants: 20, legs: 2, relegationSpots: 0 } : definition;
  if (definition.country !== 'BR') return definition;
  const sizes = nationalSizesByEdition[year] ?? nationalSizes2028;
  const participants = sizes[definition.id as keyof typeof sizes] ?? definition.participants;
  if (definition.id !== 'BR-C') return { ...definition, participants };
  const { legs, relegationSpots } = serieCFormat(year, currentPyramidVersion);
  return { ...definition, participants, legs, relegationSpots };
}
export const countryOf = (country?: CountryId) => countries[country ?? 'BR'];
export const defaultStartDate = '2026-08-01';
export const spanishStartDate = '2027-07-01';
export const seasonDays = 364;

export interface CareerSettings {
  activeLeagueIds: string[];
  startDate: string;
  databaseVersion: number;
  day: number;
  pyramidVersion?: PyramidVersion;
  spainYear?: number;
}

export const competitionYear = (settings: CareerSettings, season: number) =>
  settings.pyramidVersion ? Number(settings.startDate.slice(0, 4)) + season - 1 : undefined;

export const fixtureCount = (definition: LeagueDefinition) => definition.participants * (definition.participants - 1) * definition.legs / 2;

export const serieDFormat = {
  groupSize: 6, groupLegs: 2, federationLimit: 3, advancePerGroup: 4,
  tiebreak: 'penalties', playoffTiebreak: 'ranking',
} satisfies { groupSize: number; groupLegs: 1 | 2; federationLimit: number; advancePerGroup: number;
  tiebreak: 'penalties' | 'ranking'; playoffTiebreak: 'penalties' | 'ranking' };

export const roundRobinRounds = (participants: number, legs: number) => (participants - (participants % 2 ? 0 : 1)) * legs;

export function editionFixtureCount(entry: LeagueDefinition, active: string[], year = pyramidFirstYear): number {
  if (active.includes('ESP-2') || active.includes('ESP-3')) {
    if (entry.id === 'ESP-2') return fixtureCount(entry) + 6;
    if (entry.id === 'ESP-3') return entry.participants * (entry.participants / 2 - 1) + 12;
  }
  const definition = leagueForSeason(entry, year);
  if (definition.id === 'BR-D') {
    const { groupSize, groupLegs, advancePerGroup } = serieDFormat;
    return definition.participants * (groupSize - 1) * groupLegs / 2
      + (definition.participants / groupSize * advancePerGroup - 1 + 2) * 2;
  }
  if (definition.id === 'BR-C') {
    const { participants, legs } = definition;
    const { groupCount, laterStages } = serieCFormat(year, currentPyramidVersion);
    const groupMatches = participants * (participants / groupCount - 1) * legs / 2;
    if (!laterStages) return groupMatches;
    return groupMatches + laterStages.groups.reduce((total, group) => total + group.length * (group.length - 1) * laterStages.legs / 2, 0)
      + (laterStages.title === 'two-leg-final' ? 2 : 0);
  }
  return fixtureCount(definition) + (definition.id === 'BR-B' && active.includes('BR-A') ? serieBPlayoffs.pairings.length * 2 : 0);
}

export function leagueDay(definition: LeagueDefinition, round: number): number {
  const weeks = definition.lastWeek - definition.firstWeek;
  const rounds = roundRobinRounds(definition.participants, definition.legs);
  const slot = Math.floor((round - 1) * (weeks * 2) / Math.max(1, rounds - 1));
  return (definition.firstWeek + Math.floor(slot / 2)) * 7 + (slot % 2) * 3;
}

export function careerDate(settings: CareerSettings, season: number, day: number): Date {
  const date = new Date(`${settings.startDate}T12:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + season - 1);
  date.setUTCDate(date.getUTCDate() + day);
  return date;
}

export const daysBetween = (start: Date, end: Date) => Math.round((end.getTime() - start.getTime()) / 86_400_000);
export const careerSeasonEnd = (settings: CareerSettings, season: number) => settings.spainYear === undefined
  ? seasonDays - 1 : daysBetween(careerDate(settings, season, 0), careerDate(settings, season + 1, 0)) - 1;
export const spanishSeasonOffset = (settings: CareerSettings, season: number, year = settings.spainYear!) =>
  daysBetween(careerDate(settings, season, 0), new Date(Date.UTC(year, 6, 1, 12)));
export const spanishEditionLabel = (year: number) => `${year}/${String(year + 1).slice(-2)}`;
