import type { Team } from '../models';
import { daysBetween } from './leagueCatalog';

type Seed = readonly [group: number, rank: number];
type Pairing = readonly [Seed, Seed];
type MonthDay = readonly [month: number, day: number];
interface SpanishFormat {
  groups: number;
  direct: number;
  semifinals: readonly Pairing[];
  finals: readonly (readonly [number, number])[];
  first: MonthDay;
  last: MonthDay;
  playoffDates: readonly MonthDay[];
}

const formats2026: Readonly<Record<string, SpanishFormat>> = {
  'ESP-1': { groups: 1, direct: 0, semifinals: [], finals: [], first: [8, 15], last: [5, 16], playoffDates: [] },
  'ESP-2': { groups: 1, direct: 2, semifinals: [[[0, 2], [0, 5]], [[0, 3], [0, 4]]], finals: [[0, 1]],
    first: [8, 16], last: [5, 23], playoffDates: [[5, 27], [5, 31], [6, 4], [6, 8]] },
  'ESP-3': { groups: 2, direct: 1,
    semifinals: [[[0, 1], [1, 4]], [[1, 2], [0, 3]], [[1, 1], [0, 4]], [[0, 2], [1, 3]]],
    finals: [[0, 1], [2, 3]], first: [8, 23], last: [6, 9], playoffDates: [[6, 13], [6, 17], [6, 21], [6, 25]] },
};
const formatsByYear: Readonly<Partial<Record<number, Readonly<Record<string, SpanishFormat>>>>> = { 2026: formats2026 };
export const spanishFormat = (id: string, year: number) => (formatsByYear[year] ?? formats2026)[id];

export const spanishLeagueIncome: Readonly<Record<string, number>> = { 'ESP-1': 58_000, 'ESP-2': 44_000, 'ESP-3': 34_000 };

export function spanishDates(format: SpanishFormat, year: number, rounds: number, offset: number) {
  const july = new Date(Date.UTC(year, 6, 1, 12));
  const day = ([month, date]: MonthDay) => daysBetween(july, new Date(Date.UTC(year + Number(month < 7), month - 1, date, 12)));
  const first = day(format.first);
  const last = day(format.last);
  const winterStart = day([12, 23]);
  const winterEnd = day([1, 6]);
  const available = Array.from({ length: last - first + 1 }, (_, index) => first + index)
    .filter((date) => date < winterStart || date > winterEnd);
  return [...Array.from({ length: rounds }, (_, index) => available[Math.round(index * (available.length - 1) / (rounds - 1))]),
    ...format.playoffDates.map(day)].map((date) => date + offset);
}

// Each axis gives a balanced geographic split. Choose the split with the shortest internal travel.
export function spanishGroups(teams: Team[], count: number): Team[][] {
  const sorted = [...teams].sort((a, b) => a.id.localeCompare(b.id));
  if (count === 1) return [sorted];
  const point = (team: Team) => [(team.longitude ?? -3.7) * .77, team.latitude ?? 40.4] as const;
  const split = (angle: number) => {
    const order = [...sorted].sort((a, b) => {
      const [ax, ay] = point(a);
      const [bx, by] = point(b);
      return (ax - bx) * Math.cos(angle) + (ay - by) * Math.sin(angle) || a.id.localeCompare(b.id);
    });
    return Array.from({ length: count }, (_, group) => order.slice(group * order.length / count, (group + 1) * order.length / count));
  };
  const cost = (groups: Team[][]) => groups.reduce((total, group) => total + group.reduce((sum, a, index) => {
    const [x, y] = point(a);
    return sum + group.slice(index + 1).reduce((distances, b) => {
      const [bx, by] = point(b);
      return distances + (x - bx) ** 2 + (y - by) ** 2;
    }, 0);
  }, 0), 0);
  return Array.from({ length: 12 }, (_, index) => {
    const groups = split(index * Math.PI / 12);
    return { groups, cost: cost(groups) };
  }).sort((a, b) => a.cost - b.cost)[0].groups;
}

type EuropeanCompetition = 'Champions League' | 'Europa League' | 'Conference League';
type EuropeanPlace = { position: number; competition: EuropeanCompetition };
export interface SpanishEuropeanAccess {
  championsLeague: number;
  europaLeague: number;
  conferenceLeague: number;
  performanceSpot?: boolean;
  cupWinnerPosition?: number;
  titleHolderPlaces?: readonly EuropeanPlace[];
}
const leagueAccess: SpanishEuropeanAccess = { championsLeague: 4, europaLeague: 1, conferenceLeague: 1 };
const europeanAccessByYear: Readonly<Partial<Record<number, SpanishEuropeanAccess>>> = { 2026: leagueAccess };

export function spanishEuropeanPlaces(year: number, access = europeanAccessByYear[year] ?? leagueAccess): EuropeanPlace[] {
  const places = [...(access.titleHolderPlaces ?? [])];
  const allocate = (competition: EuropeanCompetition, count: number) => {
    let position = 1;
    for (let assigned = 0; assigned < count; assigned++) {
      while (places.some((place) => place.position === position)) position++;
      places.push({ position: position++, competition });
    }
  };
  allocate('Champions League', access.championsLeague + Number(!!access.performanceSpot));
  const cup = access.cupWinnerPosition;
  if (cup && !places.some(({ position }) => position === cup)) places.push({ position: cup, competition: 'Europa League' });
  allocate('Europa League', access.europaLeague + Number(!!cup && !places.some(({ position, competition }) => position === cup && competition === 'Europa League')));
  allocate('Conference League', access.conferenceLeague);
  return places.sort((a, b) => a.position - b.position);
}
