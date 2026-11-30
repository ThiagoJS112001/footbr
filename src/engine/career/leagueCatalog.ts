export const countries = {
  BR: { name: 'Brasil', flag: '🇧🇷' }, ENG: { name: 'Inglaterra', flag: '⚽' },
  ESP: { name: 'Espanha', flag: '🇪🇸' }, ITA: { name: 'Itália', flag: '🇮🇹' },
  GER: { name: 'Alemanha', flag: '🇩🇪' }, FRA: { name: 'França', flag: '🇫🇷' },
  POR: { name: 'Portugal', flag: '🇵🇹' }, ARG: { name: 'Argentina', flag: '🇦🇷' },
} as const;

export type CountryId = keyof typeof countries;
export type Tiebreak = 'wins' | 'goalDifference' | 'goalsFor';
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

const brazil = { country: 'BR', participants: 20, legs: 2, firstWeek: 22, lastWeek: 50, tiebreaks: ['wins', 'goalDifference', 'goalsFor'], transferMonths: [1, 2, 7, 8] } as const;
const europe = { division: 1, legs: 2, firstWeek: 2, lastWeek: 42, continentalSpots: 0, tiebreaks: ['goalDifference', 'goalsFor', 'wins'], transferMonths: [1, 7, 8] } as const;

export const leagueCatalog: readonly LeagueDefinition[] = [
  { ...brazil, id: 'BR-A', name: 'Série A', division: 1, strength: 70, cash: 1, sponsor: 1, prize: 150_000, continentalSpots: 4, relegationSpots: 4 },
  { ...brazil, id: 'BR-B', name: 'Série B', division: 2, strength: 55, cash: 1, sponsor: 1, prize: 75_000, continentalSpots: 0, promotionSpots: 4, relegationSpots: 4 },
  { ...brazil, id: 'BR-C', name: 'Série C', division: 3, strength: 40, cash: 1, sponsor: 1, prize: 50_000, continentalSpots: 0, promotionSpots: 4 },
  { ...europe, id: 'ENG-1', name: 'Premier League', country: 'ENG', participants: 20, strength: 76, cash: 1.35, sponsor: 1.32, prize: 190_000, cities: ['Londres', 'Manchester', 'Liverpool', 'Leeds', 'Birmingham', 'Newcastle', 'Brighton', 'Nottingham', 'Southampton', 'Bristol'] },
  { ...europe, id: 'ESP-1', name: 'La Liga', country: 'ESP', participants: 20, strength: 73, cash: 1.23, sponsor: 1.22, prize: 172_000, tiebreaks: ['goalDifference', 'goalsFor'], cities: ['Madrid', 'Barcelona', 'Sevilha', 'Valência', 'Bilbao', 'Vigo', 'Santander', 'Granada', 'Málaga', 'Pamplona'] },
  { ...europe, id: 'ITA-1', name: 'Serie A', country: 'ITA', participants: 20, strength: 72, cash: 1.2, sponsor: 1.18, prize: 165_000, cities: ['Roma', 'Milão', 'Turim', 'Nápoles', 'Florença', 'Gênova', 'Bolonha', 'Bérgamo', 'Verona', 'Parma'] },
  { ...europe, id: 'GER-1', name: 'Bundesliga', country: 'GER', participants: 18, firstWeek: 3, lastWeek: 41, strength: 71, cash: 1.2, sponsor: 1.16, prize: 165_000, cities: ['Berlim', 'Munique', 'Dortmund', 'Hamburgo', 'Leipzig', 'Bremen', 'Frankfurt', 'Colônia', 'Stuttgart'] },
  { ...europe, id: 'FRA-1', name: 'Ligue 1', country: 'FRA', participants: 18, strength: 68, cash: 1.12, sponsor: 1.12, prize: 145_000, cities: ['Paris', 'Marselha', 'Lyon', 'Lille', 'Nice', 'Nantes', 'Bordeaux', 'Rennes', 'Estrasburgo'] },
  { ...europe, id: 'POR-1', name: 'Primeira Liga', country: 'POR', participants: 18, lastWeek: 40, strength: 63, cash: 1.02, sponsor: 1.04, prize: 120_000, cities: ['Lisboa', 'Porto', 'Braga', 'Coimbra', 'Faro', 'Aveiro', 'Setúbal', 'Guimarães', 'Funchal'] },
  { id: 'ARG-1', name: 'Primera División', country: 'ARG', division: 1, participants: 28, legs: 1, firstWeek: 23, lastWeek: 49, strength: 65, cash: .95, sponsor: .98, prize: 110_000, continentalSpots: 4, tiebreaks: ['goalDifference', 'goalsFor'], transferMonths: [1, 2, 7, 8], cities: ['Buenos Aires', 'Rosario', 'Córdoba', 'La Plata', 'Santa Fe', 'Mendoza', 'Tucumán', 'Mar del Plata', 'San Juan', 'Salta', 'Junín', 'Tigre', 'Banfield', 'Avellaneda'] },
];

const definitions = new Map(leagueCatalog.map((league) => [league.id, league]));
export const leagueDefinition = (id?: string) => id ? definitions.get(id) : undefined;
export const countryOf = (country?: CountryId) => countries[country ?? 'BR'];
export const defaultStartDate = '2026-08-01';
export const seasonDays = 364;

export interface CareerSettings {
  activeLeagueIds: string[];
  startDate: string;
  databaseVersion: number;
  day: number;
}

export const fixtureCount = (definition: LeagueDefinition) => definition.participants * (definition.participants - 1) * definition.legs / 2;

export function leagueDay(definition: LeagueDefinition, round: number): number {
  const weeks = definition.lastWeek - definition.firstWeek;
  const rounds = (definition.participants - (definition.participants % 2 ? 0 : 1)) * definition.legs;
  const slot = Math.floor((round - 1) * (weeks * 2) / Math.max(1, rounds - 1));
  return (definition.firstWeek + Math.floor(slot / 2)) * 7 + (slot % 2) * 3;
}

export function careerDate(settings: CareerSettings, season: number, day: number): Date {
  const date = new Date(`${settings.startDate}T12:00:00Z`);
  date.setUTCFullYear(date.getUTCFullYear() + season - 1);
  date.setUTCDate(date.getUTCDate() + day);
  return date;
}
