import type { Team } from '../models';
import type { Career } from './career';

type Divisions = Pick<Career, 'league' | 'otherLeague' | 'extraLeague' | 'additionalLeagues' | 'settings'>;
export const allWorldLeagues = ({ league, otherLeague, extraLeague, additionalLeagues }: Divisions) => [league, otherLeague, ...(extraLeague ? [extraLeague] : []), ...(additionalLeagues ?? [])];
export const worldLeagues = (career: Divisions) => allWorldLeagues(career).filter((league) => !career.settings || career.settings.activeLeagueIds.includes(league.competitionId!));
export const worldTeams = (career: Divisions) => allWorldLeagues(career).flatMap((league) => league.teams);
export const activeTeams = (career: Divisions) => worldLeagues(career).flatMap((league) => league.teams);
export function arrangeDivisions(leagues: Career['league'][], league: Career['league']) {
  const [otherLeague, extraLeague, ...additionalLeagues] = leagues.filter((division) => division !== league);
  return { league, otherLeague, extraLeague, additionalLeagues: additionalLeagues.length ? additionalLeagues : undefined };
}
export const ownTeam = (career: Career) => worldTeams(career).find((t) => t.id === career.selectedTeamId)!;
export function requireManagedClub(career: Career): void {
  if (!career.selectedTeamId || !worldTeams(career).some((t) => t.id === career.selectedTeamId)) throw new Error('Escolha um clube primeiro.');
  if (career.systems.board.status === 'dismissed') throw new Error('Seu vínculo foi encerrado. Escolha um novo emprego para gerenciar um clube.');
}
export const completedRounds = (career: Pick<Career, 'league'>) => career.league.schedule.filter((r) => r.matches.every((m) => m.status === 'finished')).length;
export const monthlyPayroll = (team: Team) => team.squad.reduce((sum, p) => sum + (p.contract?.salary ?? 0), 0);
export function replaceTeams(career: Career, teams: Team[]): Career {
  const replacements = new Map(teams.map((t) => [t.id, { ...t, payroll: monthlyPayroll(t) }]));
  const leagues = allWorldLeagues(career).map((league) => league.teams.some((team) => replacements.has(team.id))
    ? { ...league, teams: league.teams.map((t) => replacements.get(t.id) ?? t) } : league);
  return { ...career, ...arrangeDivisions(leagues, leagues[0]) };
}
