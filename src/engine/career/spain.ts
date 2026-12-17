import type { League, Team } from '../models';
import { generateTeam } from '../generators/team';
import { leagueComplete, promotedClubs, relegatedClubs, spanishPhase } from '../league/phases';
import { isSpanishLeague, spanishReserveId } from './leagueCatalog';
import { monthlyPayroll } from './world';

const locations = [
  ['Madrid', 'Madrid', 40.42, -3.70], ['Barcelona', 'Catalunha', 41.39, 2.16], ['Sevilha', 'Andaluzia', 37.39, -5.99],
  ['Valência', 'Comunidade Valenciana', 39.47, -.38], ['Bilbao', 'País Basco', 43.26, -2.93], ['Vigo', 'Galícia', 42.23, -8.72],
  ['Santander', 'Cantábria', 43.46, -3.81], ['Granada', 'Andaluzia', 37.18, -3.60], ['Málaga', 'Andaluzia', 36.72, -4.42],
  ['Pamplona', 'Navarra', 42.81, -1.64], ['Oviedo', 'Astúrias', 43.36, -5.85], ['León', 'Castela e Leão', 42.60, -5.57],
  ['Zaragoza', 'Aragão', 41.65, -.89], ['Girona', 'Catalunha', 41.98, 2.82], ['Tarragona', 'Catalunha', 41.12, 1.24],
  ['Villarreal', 'Comunidade Valenciana', 39.94, -.10], ['Murcia', 'Múrcia', 37.99, -1.13], ['Albacete', 'Castela-Mancha', 38.99, -1.86],
  ['Badajoz', 'Extremadura', 38.88, -6.97], ['Logroño', 'La Rioja', 42.46, -2.45], ['Palma', 'Baleares', 39.57, 2.65],
  ['Huelva', 'Andaluzia', 37.26, -6.95], ['A Coruña', 'Galícia', 43.37, -8.40], ['Las Palmas', 'Canárias', 28.13, -15.43],
] as const;
const suffixes = [
  ['Unión', 'Deportivo', 'Atlético', 'Sporting', 'Estrella', 'Cultural'],
  ['Olímpico', 'Racing', 'Recreativo', 'Náutico', 'Ferroviario', 'Juventud'],
  ['Gimnástico', 'Arenas', 'Montaña', 'Industrial', 'Vanguardia', 'Universitario'],
] as const;
const economy = [
  { strength: 72, reputation: 72, salary: 1.13, value: 1.10, seats: 32_000, ticket: 56, months: 11 },
  { strength: 59, reputation: 53, salary: .63, value: .82, seats: 14_000, ticket: 32, months: 9 },
  { strength: 47, reputation: 38, salary: .39, value: .57, seats: 5_200, ticket: 19, months: 8 },
  { strength: 41, reputation: 28, salary: .30, value: .44, seats: 2_700, ticket: 14, months: 7 },
] as const;

export function spanishClub(id: string, slot: number, division: number, seed: number, parent?: Team, existing?: Team): Team {
  const profile = economy[division - 1];
  const [city, region, latitude, longitude] = locations.find(([city]) => city === (parent ?? existing)?.city)
    ?? locations[(slot + (division - 1) * 5) % locations.length];
  const team = existing ?? generateTeam((seed ^ Math.imul(slot + division * 101, 0x9e3779b9)) >>> 0,
    profile.strength - 7 + slot * 13 % 15);
  const names = suffixes[Math.max(0, division - 2)];
  const name = parent ? `${parent.name} B` : existing?.name ?? `${city} ${names[(slot + Math.floor(slot / locations.length)) % names.length]}`;
  const squad = team.squad.map((player, index) => ({ ...player,
    id: existing ? player.id : `${id}-player-${index + 1}`, currentTeamId: id,
    nationality: existing ? player.nationality : 'Espanha',
    potential: player.potential ?? Math.min(94, player.overall + (player.age <= 23 ? 10 : 3)),
    marketValue: Math.round(player.marketValue * profile.value),
    contract: player.contract && { ...player.contract, salary: Math.max(1_000, Math.round(player.contract.salary * profile.salary)) },
  }));
  const payroll = monthlyPayroll({ ...team, squad });
  return { ...team, id, name, city, region, latitude, longitude, squad, payroll, division, countryId: 'ESP',
    parentClubId: parent?.id, reputation: profile.reputation + (slot * 17 % 19) - 9,
    budget: payroll * profile.months + profile.seats * 35,
    stadium: { ...team.stadium, name: team.identity ? team.stadium.name : `Estadio ${city}`, capacity: Math.round(profile.seats * (.68 + (slot * 13 % 19) / 20)), ticketPrice: profile.ticket } };
}

export const initialSpanishReserves = 30;
export const spanishReserveIncome = (club: Team) => 13_000 + club.reputation * 260 + Math.round(club.stadium.capacity * club.stadium.ticketPrice * .07);

export function spanishReserves(teams: Team[]): League {
  return { id: spanishReserveId, competitionId: spanishReserveId, name: 'Espanha · Divisões não jogáveis',
    teams: teams.map((team) => ({ ...team, countryId: 'ESP', leagueId: spanishReserveId, division: 4 })), schedule: [], standings: [],
    rules: { promotionSpots: 0, qualificationSpots: 0, relegationSpots: 0 } };
}

export function prepareSpanishEligibility(league: League, world: readonly League[]) {
  const phases = spanishPhase(league);
  if (!phases || league.id === 'ESP-1') return league;
  const upper = world.find(({ id }) => id === (league.id === 'ESP-2' ? 'ESP-1' : 'ESP-2'))!;
  const relegated = new Set(relegatedClubs(upper));
  const top = world.find(({ id }) => id === 'ESP-1')!;
  const topDrops = new Set(relegatedClubs(top));
  const topStaying = new Set(top.teams.map(({ id }) => id).filter((id) => !topDrops.has(id)));
  if (league.id === 'ESP-3') for (const id of promotedClubs(upper)) topStaying.add(id);
  return { ...league, phases: { ...phases,
    administrative: league.teams.filter((team) => team.parentClubId && relegated.has(team.parentClubId)).map(({ id }) => id),
    ineligible: league.teams.filter((team) => team.parentClubId && (league.id === 'ESP-2' || !topStaying.has(team.parentClubId)))
      .map(({ id }) => id) } };
}

function simulatedForm(id: string, year: number, seed: number) {
  let hash = (seed ^ Math.imul(year, 0x9e3779b9)) >>> 0;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  return ((hash ^ hash >>> 15) >>> 0) / 0x1_0000_0000;
}

export function spanishReserveCandidates(reserves: Team[], tier: ReadonlyMap<string, number>, slots: number, year: number, seed: number) {
  const score = (club: Team) => club.reputation * .27
    + club.squad.reduce((sum, player) => sum + player.overall, 0) / Math.max(1, club.squad.length) * .35
    + simulatedForm(club.id, year, seed) * 44;
  const candidates = reserves.filter((club) => !club.parentClubId || (tier.get(club.parentClubId) ?? 4) < 3)
    .map((club) => ({ club, score: score(club) })).sort((a, b) => b.score - a.score || a.club.id.localeCompare(b.club.id));
  const regions = new Map<string, number>();
  const chosen: Team[] = [];
  while (chosen.length < slots && candidates.length) {
    const priority = (entry: typeof candidates[number]) => entry.score - (regions.get(entry.club.region ?? '') ?? 0) * 3;
    const best = candidates.reduce((index, entry, candidate) => priority(entry) > priority(candidates[index]) ? candidate : index, 0);
    const [{ club }] = candidates.splice(best, 1);
    chosen.push(club);
    regions.set(club.region ?? '', (regions.get(club.region ?? '') ?? 0) + 1);
  }
  if (chosen.length !== slots) throw new Error('Clubes espanhóis elegíveis insuficientes para preencher a Primera Federación.');
  return chosen;
}

export function spanishMembership(leagues: readonly League[], teams: Team[], year: number, seed: number) {
  const divisions = leagues.filter((league) => isSpanishLeague(league.id)).sort((a, b) => a.id.localeCompare(b.id));
  const tier = new Map(teams.filter((team) => team.countryId === 'ESP').map((team) => [team.id, team.division]));
  for (const [index, league] of divisions.entries()) {
    if (!leagueComplete(league) || promotedClubs(league).length !== league.rules.promotionSpots
      || relegatedClubs(league).length !== league.rules.relegationSpots) throw new Error(`Acessos ou rebaixamentos inconsistentes em ${league.name}.`);
    for (const id of promotedClubs(league)) tier.set(id, index);
    for (const id of relegatedClubs(league)) tier.set(id, index + 2);
  }
  const reserves = teams.filter((team) => team.leagueId === spanishReserveId);
  for (const club of spanishReserveCandidates(reserves, tier, divisions[2].rules.relegationSpots, year, seed)) tier.set(club.id, 3);
  for (const team of teams) {
    const own = tier.get(team.id);
    if (own !== undefined && own < 4 && team.parentClubId && own <= (tier.get(team.parentClubId) ?? 4)) {
      throw new Error(`Divisão incompatível com o clube principal de ${team.name}.`);
    }
  }
  return tier;
}
