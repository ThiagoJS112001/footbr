import type { Team, Match, Player, PlayerPosition, Tactic } from '../engine/models';
import { positionFit } from '../engine/models/positionCompatibility';

export const formationLabel = (formation: string) => formation === '4-1-2-1-2' ? '4-4-2 Losango' : formation;
export const postureLabels: Record<Tactic['style'], string> = { defensive: 'Defensiva', balanced: 'Equilibrada', attacking: 'Ofensiva' };
export const markingLabels: Record<Tactic['markingIntensity'], string> = { low: 'Leve', medium: 'Normal', high: 'Intensa' };

export const positionLabels: Record<PlayerPosition, string> = {
  GK: 'GOL', CB: 'ZAG', LB: 'LE', RB: 'LD', DM: 'VOL', CM: 'MC', AM: 'MEI', LW: 'PE', RW: 'PD', ST: 'ATA',
};
const tacticalPositionOrder: readonly PlayerPosition[] = ['GK', 'LB', 'RB', 'CB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST'];
export const positionOrder = (position: PlayerPosition) => tacticalPositionOrder.indexOf(position);
export const positionNames: Record<PlayerPosition, string> = {
  GK: 'Goleiro', CB: 'Zagueiro', LB: 'Lateral esquerdo', RB: 'Lateral direito', DM: 'Volante', CM: 'Meia central',
  AM: 'Meia ofensivo', LW: 'Ponta esquerda', RW: 'Ponta direita', ST: 'Atacante',
};
export const fitLabels = { natural: 'Posição natural', adapted: 'Adaptado', risky: 'Improvisação de alto risco' } as const;
export const fitDetail = (player: Player, position: PlayerPosition) => {
  const { compatibility, effective, status } = positionFit(player, position);
  return `${player.name} · Posição natural: ${positionNames[player.primaryPosition]} · Posição atual: ${positionNames[position]} · Força original: ${player.overall} · Força efetiva: ${Math.round(effective)} · Compatibilidade: ${compatibility}% · ${fitLabels[status]}.${status === 'risky' ? ' O jogador poderá apresentar desempenho muito abaixo do esperado.' : ''}`;
};
export const averageOverall = (team: Team) => team.squad.reduce((sum, player) => sum + player.overall, 0) / team.squad.length;
export function averageEffectiveOverall(players: (Player | undefined)[], slots: readonly PlayerPosition[]) {
  const ratings = players.flatMap((player, index) => player ? [positionFit(player, slots[index]).effective] : []);
  return ratings.length ? Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) : null;
}
export const currency = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value);
export const padRound = (round: number) => String(round).padStart(2, '0');
/** O calendário do motor usa intervalos de sete dias. Esta é sua representação visual. */
export function seasonDate(season: number, round: number, matchDay: boolean | number = false, baseYear = 2026): string {
  const offset = typeof matchDay === 'number' ? matchDay : matchDay ? 2 : 0;
  const date = new Date(Date.UTC(baseYear + season - 1, 0, 12 + (round - 1) * 7 + offset));
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(date).replaceAll(' de ', ' ').replaceAll('.', '');
}
export function matchOutcome(match: Match, teamId: string): 'V' | 'E' | 'D' {
  if (!match.score) throw new Error('Partida sem resultado.');
  if (match.winnerTeamId) return match.winnerTeamId === teamId ? 'V' : 'D';
  const home = match.homeTeamId === teamId;
  const own = home ? match.score.home : match.score.away;
  const opponent = home ? match.score.away : match.score.home;
  return own === opponent ? 'E' : own > opponent ? 'V' : 'D';
}
