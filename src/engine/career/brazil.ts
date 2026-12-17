import type { League, Team } from '../models';
import { generateTeam } from '../generators/team';
import { regionalLeagueId } from './leagueCatalog';
import { monthlyPayroll } from './world';

const locations = [
  ['AC', 'Norte', 'Rio Branco', -10, -68], ['RO', 'Norte', 'Porto Velho', -9, -64],
  ['AM', 'Norte', 'Manaus', -3, -60], ['RR', 'Norte', 'Boa Vista', 3, -61],
  ['PA', 'Norte', 'Belém', -1, -48], ['AP', 'Norte', 'Macapá', 0, -51],
  ['TO', 'Norte', 'Palmas', -10, -48], ['MA', 'Nordeste', 'São Luís', -3, -44],
  ['PI', 'Nordeste', 'Teresina', -5, -43], ['CE', 'Nordeste', 'Fortaleza', -4, -39],
  ['RN', 'Nordeste', 'Natal', -6, -35], ['PB', 'Nordeste', 'João Pessoa', -7, -35],
  ['PE', 'Nordeste', 'Recife', -8, -35], ['AL', 'Nordeste', 'Maceió', -10, -36],
  ['SE', 'Nordeste', 'Aracaju', -11, -37], ['BA', 'Nordeste', 'Salvador', -13, -39],
  ['ES', 'Sudeste', 'Vitória', -20, -40], ['RJ', 'Sudeste', 'Rio de Janeiro', -23, -43],
  ['MG', 'Sudeste', 'Belo Horizonte', -20, -44], ['DF', 'Centro-Oeste', 'Brasília', -16, -48],
  ['GO', 'Centro-Oeste', 'Goiânia', -17, -49], ['MT', 'Centro-Oeste', 'Cuiabá', -16, -56],
  ['MS', 'Centro-Oeste', 'Campo Grande', -20, -55], ['SP', 'Sudeste', 'São Paulo', -24, -47],
  ['PR', 'Sul', 'Curitiba', -25, -49], ['SC', 'Sul', 'Florianópolis', -28, -49],
  ['RS', 'Sul', 'Porto Alegre', -30, -51],
] as const;

const geography = new Map<string, typeof locations[number]>(locations.map((place) => [place[0], place]));
export const regionOfState = (state?: string) => state ? geography.get(state)?.[1] : undefined;
export const federationOrder = (state?: string) => locations.findIndex(([id]) => state === id);
const locationAt = (slot: number) => locations[slot % locations.length];
export function provisionalGeography(team: Team, slot: number): Team {
  const [state, region] = locationAt(slot);
  return { ...team, state, region };
}

export const lowerDivisionEconomy = {
  initialPayrollMonths: 9, salaryFactor: .52, minSalary: 850, ticket: 18, capacity: 3_600,
  operatingWeeks: 52, communityIncome: .82, regionalSponsor: .12, debtInterest: .003,
  homeGateShare: .28, maintenancePerSeat: .28, stagePrize: 16_000, regionalSales: 12_000,
} as const;

export const isLocalClub = (team: Team) => team.leagueId === 'BR-D' || team.leagueId === regionalLeagueId;

export function localClubEconomy(team: Team): Team {
  const options = lowerDivisionEconomy;
  const squad = team.squad.map((player) => player.contract ? { ...player, contract: { ...player.contract,
    salary: Math.max(options.minSalary, Math.round(player.contract.salary * options.salaryFactor)) } } : player);
  const payroll = monthlyPayroll({ ...team, squad });
  return { ...team, squad, payroll, budget: payroll * options.initialPayrollMonths };
}

export function provisionalBrazilClub(id: string, slot: number, seed: number, strength: number): Team {
  const [state, region, city] = locationAt(slot);
  const team = generateTeam((seed ^ Math.imul(slot + 1, 0x9e3779b9)) >>> 0, strength + slot * 11 % 13);
  const name = `${team.name} (${state})`;
  const stadium = id.includes('BR-C') ? { ...team.stadium, name: `Estádio ${team.city}` }
    : { name: `Estádio ${team.city}`, capacity: lowerDivisionEconomy.capacity + slot * 95 % 5100,
      ticketPrice: lowerDivisionEconomy.ticket + slot % 9 };
  return { ...team, id, name, city, state, region, stadium, countryId: 'BR',
    squad: team.squad.map((player, i) => ({ ...player, nationality: 'Brasil', id: `${id}-player-${i + 1}`, currentTeamId: id })) };
}

export function regionalLeague(teams: Team[]): League {
  return { id: regionalLeagueId, competitionId: regionalLeagueId, name: 'Fora das divisões nacionais',
    teams: teams.map((team) => ({ ...team, countryId: 'BR', leagueId: regionalLeagueId, division: 0 })), standings: [], schedule: [],
    rules: { promotionSpots: 0, qualificationSpots: 0, relegationSpots: 0 } };
}

const distance = (a: Team, b: Team) => {
  const x = geography.get(a.state ?? '');
  const y = geography.get(b.state ?? '');
  if (!x || !y) return 10_000;
  return (x[2] === y[2] ? 0 : (x[3] - y[3]) ** 2 + .85 * (x[4] - y[4]) ** 2) + Number(a.region !== b.region) * 4;
};

export function regionalGroups(teams: Team[], size: number, federationLimit: number): Team[][] {
  if (teams.length % size) throw new Error('Quantidade incompatível com o tamanho dos grupos.');
  let remaining = [...teams].sort((a, b) => federationOrder(a.state) - federationOrder(b.state) || a.id.localeCompare(b.id));
  const groups: Team[][] = [];
  const federation = (team: Team) => team.state ?? team.id;
  while (remaining.length) {
    const groupsLeft = remaining.length / size - 1;
    const counts = new Map<string, number>();
    for (const team of remaining) counts.set(federation(team), (counts.get(federation(team)) ?? 0) + 1);
    if ([...counts.values()].some((count) => count > (groupsLeft + 1) * federationLimit)) {
      throw new Error('O limite por federação é incompatível com os participantes.');
    }
    const anchor = remaining[0];
    remaining.sort((a, b) => distance(anchor, a) - distance(anchor, b) || federationOrder(a.state) - federationOrder(b.state) || a.id.localeCompare(b.id));
    const used = new Map<string, number>();
    const group: Team[] = [];
    for (const team of remaining) {
      const state = federation(team);
      if ((used.get(state) ?? 0) >= (counts.get(state) ?? 0) - groupsLeft * federationLimit) continue;
      group.push(team);
      used.set(state, (used.get(state) ?? 0) + 1);
    }
    const chosen = new Set(group.map(({ id }) => id));
    for (const team of remaining) {
      if (group.length === size) break;
      const state = federation(team);
      if (chosen.has(team.id) || (used.get(state) ?? 0) >= federationLimit) continue;
      group.push(team);
      chosen.add(team.id);
      used.set(state, (used.get(state) ?? 0) + 1);
    }
    groups.push(group);
    remaining = remaining.filter(({ id }) => !chosen.has(id));
    remaining.sort((a, b) => federationOrder(a.state) - federationOrder(b.state) || a.id.localeCompare(b.id));
  }
  return groups;
}

export const serieDQualification = { minimumPerFederation: 1, stateResultsWeight: 20, nationalFormWeight: 10 };

function drawScore(id: string, year: number) {
  let hash = year;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash ^ hash >>> 16) >>> 0) / 0x1_0000_0000;
}

export function qualifySerieD(eligible: Team[], guaranteed: string[], previous: League, stateWinners: ReadonlySet<string>,
  year: number, slots: number): Team[] {
  const byId = new Map(eligible.map((team) => [team.id, team]));
  const chosen = new Set(guaranteed.filter((id) => byId.has(id)));
  if (chosen.size > slots) throw new Error('O número de vagas garantidas excede o tamanho da Série D.');
  const form = new Map(previous.standings.map((row) => [row.teamId, row.points / Math.max(1, row.played)]));
  const score = (team: Team) => team.reputation * .35 + (form.get(team.id) ?? 0) * serieDQualification.nationalFormWeight
    + Number(stateWinners.has(team.id)) * serieDQualification.stateResultsWeight + drawScore(team.id, year) * 45;
  const ranked = eligible.map((team) => ({ team, score: score(team) }))
    .sort((a, b) => b.score - a.score || a.team.id.localeCompare(b.team.id)).map(({ team }) => team);
  for (const [state] of locations) {
    let assigned = [...chosen].filter((id) => byId.get(id)!.state === state).length;
    for (const team of ranked) {
      if (assigned >= serieDQualification.minimumPerFederation || chosen.size === slots) break;
      if (team.state !== state || chosen.has(team.id)) continue;
      chosen.add(team.id);
      assigned++;
    }
  }
  for (const { id } of ranked) {
    if (chosen.size === slots) break;
    chosen.add(id);
  }
  if (chosen.size !== slots) throw new Error('Clubes elegíveis insuficientes para completar a Série D.');
  return [...chosen].map((id) => byId.get(id)!);
}
