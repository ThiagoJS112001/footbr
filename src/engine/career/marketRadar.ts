import type { Player, PlayerPosition, Team } from '../models';
import { formationSlots } from '../league/lineup';
import { askingPrice, type Career } from './career';
import { canSell, rosterSize, signingInterest, spendingRoom } from './market';
import { careerConfig } from './config';
import { ownTeam, worldTeams } from './world';

const average = (players: Player[]) => players.length ? players.reduce((sum, player) => sum + player.overall, 0) / players.length : 0;
const unavailable = (player: Player) => (player.injury?.remainingDays ?? 0) >= 14 || player.discipline.suspendedMatches >= 2 || player.fitness < 55;

function squadNeeds(team: Team) {
  const starters = formationSlots(team.defaultTactic.formation);
  const positions = new Set([...starters, ...team.squad.map((player) => player.primaryPosition)]);
  const reference = average(team.squad);
  return [...positions].map((position) => {
    const players = team.squad.filter((player) => player.primaryPosition === position);
    const startingSpots = starters.filter((slot) => slot === position).length;
    const target = Math.max(2, startingSpots + 1);
    const available = players.filter((player) => !unavailable(player)).length;
    const expiring = players.filter((player) => player.contract?.yearsRemaining === 1).length;
    const veterans = players.filter((player) => player.age >= 32).length;
    const strength = average(players);
    const lowDepth = Math.max(0, target - available);
    const weak = strength && strength < reference - 5;
    const succession = expiring + veterans >= players.length && players.length > 0;
    const priority = lowDepth * 5 + Math.max(0, startingSpots - available) * 6
      + Number(weak) * 3 + Number(succession) * 2 + expiring + (players.length - available) * 2;
    const reason = lowDepth ? 'Cobertura reduzida' : weak ? 'Força abaixo da média do elenco'
      : expiring ? 'Contratos perto do fim' : 'Reposição para atletas veteranos';
    return { position, count: players.length, available, strength, expiring, priority, reason, target };
  }).filter((entry) => entry.priority >= 2).sort((a, b) => b.priority - a.priority || a.position.localeCompare(b.position));
}

export interface MarketRecommendation { player: Player; fee: number; salary: number }

export function marketRadar(career: Career) {
  const team = ownTeam(career);
  const needs = squadNeeds(team);
  const shortlist = (positions: Set<PlayerPosition>) => {
    if (career.systems.board.status !== 'active' || rosterSize(career, team.id) >= 35) return [];
    const room = spendingRoom(team);
    const onLoan = new Set(career.systems.loans.filter((loan) => loan.status === 'active').map((loan) => loan.playerId));
    const lineByPosition = new Map(needs.map((need) => [need.position, need]));
    const squadStrength = average(team.squad);
    const ranked: (MarketRecommendation & { score: number })[] = [];
    function add(player: Player, seller?: Team) {
      if (unavailable(player) || onLoan.has(player.id) || positions.size && !positions.has(player.primaryPosition)) return;
      const fee = seller ? askingPrice(player) : 0;
      if (fee >= room || seller && !canSell(seller, player)) return;
      const { salary } = signingInterest(player, team, seller);
      const cost = fee + salary * careerConfig.salaryReserveMonths;
      if (cost > room) return;
      const line = lineByPosition.get(player.primaryPosition);
      const strength = line?.strength || squadStrength;
      const short = line !== undefined && line.available < line.target;
      if (player.overall < strength - (short ? 8 : 0)) return;
      const upside = Math.max(0, (player.potential ?? player.overall) - player.overall);
      const score = (line?.priority ?? 0) * 1.6 + (player.overall - strength) * 1.5
        + Math.min(15, upside) * .3 + (25 - player.age) * .25 - (cost / room) * 9;
      ranked.push({ player, fee, salary, score });
    }
    for (const seller of worldTeams(career)) {
      if (seller.id !== team.id) for (const player of seller.squad) add(player, seller);
    }
    for (const player of career.freeAgents) add(player);
    return ranked.sort((a, b) => b.score - a.score || a.fee - b.fee || a.player.id.localeCompare(b.player.id));
  };
  const ranked = shortlist(new Set(needs.map((entry) => entry.position)));
  const free = ranked.filter(({ player }) => !player.currentTeamId);
  return { needs, recommendations: needs.length ? ranked : [], free };
}
