import { allCups, competitionTeams, cupDay, cupGuests } from './cup';
import type { Match, Player } from '../models';
import { minutesPlayed } from '../league/season';
import { leagueComplete } from '../league/phases';
import type { Career } from './career';
import type { CalendarEdition, ClubSeasonRecord, PlayerSeasonRecord } from './types';
import { activeTeams, worldLeagues } from './world';

export const seasonMatches = (career: Career): Match[] => [...worldLeagues(career).flatMap((league) => league.schedule), ...allCups(career).flatMap((cup) => cup.rounds)].flatMap((r) => r.matches).filter((m) => m.status === 'finished');
export function recentClubMatches(career: Career): Match[] {
  return [...career.league.schedule.flatMap((r) => r.matches.map((match) => ({ match, order: r.day ?? r.round * 2 }))),
    ...allCups(career).flatMap((cup) => cup.rounds.flatMap((r) => r.matches.map((match) => ({
      match, order: career.settings ? cupDay(cup, r) : r.afterRound * 2 + 1,
    }))))]
    .filter(({ match }) => match.status === 'finished' && (match.homeTeamId === career.selectedTeamId || match.awayTeamId === career.selectedTeamId))
    .sort((a, b) => a.order - b.order).slice(-5).map(({ match }) => match);
}
export function currentPlayerRecords(career: Career): PlayerSeasonRecord[] {
  const teams = new Map(activeTeams(career).map((team) => [team.id, team]));
  const names = new Map([...teams.values()].flatMap((team) => team.squad).concat(career.freeAgents).map((p) => [p.id, p.name]));
  const leagues = new Map(worldLeagues(career).flatMap((league) => league.teams.map((team) => [team.id, league] as const)));
  const winners = new Set(worldLeagues(career).filter(leagueComplete).map((league) => league.standings[0]?.teamId));
  for (const transfer of career.systems.transfers) names.set(transfer.playerId, transfer.playerName);
  const records = new Map<string, PlayerSeasonRecord>();
  const get = (playerId: string, teamId: string): PlayerSeasonRecord => {
    const key = `${playerId}/${teamId}`;
    let record = records.get(key);
    if (!record) {
      const team = teams.get(teamId)!;
      const league = leagues.get(teamId)!;
      const titles = winners.has(teamId) ? [league.competitionId ? league.name : `Liga · Divisão ${team.division}`] : [];
      titles.push(...allCups(career).filter((cup) => cup.championId === teamId).map((cup) => cup.name));
      record = { playerId, playerName: names.get(playerId) ?? 'Jogador transferido', teamId, teamName: team.name, leagueId: team.leagueId, season: career.season, division: team.division, appearances: 0, minutes: 0, goals: 0, titles };
      records.set(key, record);
    }
    return record;
  };
  for (const match of seasonMatches(career)) {
    for (const teamId of [match.homeTeamId, match.awayTeamId].filter((id) => teams.has(id))) {
      for (const [id, minutes] of minutesPlayed(match, teamId)) { const r = get(id, teamId); r.appearances++; r.minutes += minutes; }
    }
    for (const event of match.events) if (event.type === 'goal' && teams.has(event.teamId)) { const r = get(event.playerId, event.teamId); r.goals++; if (event.playerName) r.playerName = event.playerName; }
  }
  return [...records.values()];
}
export function archiveSeason(career: Career): Career {
  if (career.systems.clubHistory.some((r) => r.season === career.season)) return career;
  const matches = seasonMatches(career);
  const names = new Map(competitionTeams(career).map((team) => [team.id, team.name]));
  const biggestWins = new Map<string, { match: Match; margin: number }>();
  for (const match of matches) {
    if (!match.score || match.score.home === match.score.away) continue;
    const id = match.score.home > match.score.away ? match.homeTeamId : match.awayTeamId;
    const margin = Math.abs(match.score.home - match.score.away);
    if (margin > (biggestWins.get(id)?.margin ?? 0)) biggestWins.set(id, { match, margin });
  }
  const clubs: ClubSeasonRecord[] = worldLeagues(career).flatMap((league) => league.standings.map((row) => {
    const team = league.teams.find((t) => t.id === row.teamId)!;
    const best = biggestWins.get(team.id)?.match;
    const name = (id: string) => names.get(id)!;
    return { teamId: team.id, teamName: team.name, leagueId: team.leagueId, season: career.season, division: team.division, position: row.position, points: row.points,
      goalsFor: row.goalsFor, goalsAgainst: row.goalsAgainst, leagueTitle: row.position === 1, cupTitle: career.systems.cup.championId === team.id,
      biggestWin: best ? `${name(best.homeTeamId)} ${best.score!.home}–${best.score!.away} ${name(best.awayTeamId)}` : 'Sem vitórias', biggestWinMargin: best ? Math.abs(best.score!.home - best.score!.away) : 0 };
  }));
  const records = currentPlayerRecords(career);
  const titleRounds = new Map(worldLeagues(career).map((league) => [league.id, league.phases?.kind === 'BR-B'
    ? league.phases.groupRounds : league.schedule.length]));
  const titles = records.flatMap((r) => r.titles.map((title) => ({ id: `title-${career.season}-${r.teamId}-${r.playerId}-${title}`, kind: 'title' as const, playerId: r.playerId, playerName: r.playerName, teamId: r.teamId, season: career.season, round: titleRounds.get(r.leagueId ?? '') ?? career.league.schedule.length, text: `${r.playerName} conquistou ${title} com ${r.teamName}.` })));
  return { ...career, systems: { ...career.systems,
    ...(career.settings ? { calendarHistory: [...(career.systems.calendarHistory ?? []), ...archiveCalendar(career)] } : {}),
    milestones: [...career.systems.milestones, ...titles], playerHistory: [...career.systems.playerHistory, ...records], clubHistory: [...career.systems.clubHistory, ...clubs] } };
}

function archiveCalendar(career: Career): CalendarEdition[] {
  const scores = (matches: Match[]): CalendarEdition['rounds'][number]['scores'] => matches.flatMap((match) => {
    if (!match.score) return [];
    const result: CalendarEdition['rounds'][number]['scores'][number] = [match.homeTeamId, match.awayTeamId, match.score.home, match.score.away];
    if (career.settings?.pyramidVersion && match.winnerTeamId) {
      result.push(match.winnerTeamId);
      if (match.penalties) result.push(match.penalties.home, match.penalties.away);
    }
    return [result];
  });
  return [
    ...worldLeagues(career).map((league) => ({ season: career.season, id: league.id, name: league.name, country: league.teams[0].countryId,
      guaranteedTeamIds: league.phases?.guaranteed,
      rounds: league.schedule.map(({ day, round, matches, phase, leg }) => ({
        day: day!, round, title: phase ? `${phase}${matches.some((match) => match.id.includes('-playoff-')) && league.id === 'BR-D' ? ' e playoffs' : ''} · ${leg ? leg === 1 ? 'Ida' : 'Volta' : `Rodada ${round}`}` : `Rodada ${round}`,
        scores: scores(matches),
      })) })),
    ...allCups(career).filter((cup) => cup.championId).map((cup) => ({ season: career.season, id: cup.id, name: cup.name,
      country: cup.id.startsWith('continental-') ? undefined : 'BR' as const, guests: cupGuests(cup).map(({ id, name }) => ({ id, name })),
      rounds: cup.rounds.map((stage) => ({ day: cupDay(cup, stage), round: stage.round, title: stage.name, scores: scores(stage.matches) })) })),
  ];
}
export function playerCareerTotals(career: Career, playerId: string) {
  const rows = [...career.systems.playerHistory, ...currentPlayerRecords(career)].filter((p) => p.playerId === playerId);
  return { appearances: rows.reduce((s, p) => s + p.appearances, 0), minutes: rows.reduce((s, p) => s + p.minutes, 0), goals: rows.reduce((s, p) => s + p.goals, 0), titles: [...new Set(rows.flatMap((p) => p.titles.map((title) => `${title} · T${p.season}`)))] };
}
/** Comparação usa os mesmos atributos do motor; não inventa notas adicionais. */
export function comparePlayers(left: Player, right: Player): { label: string; left: number; right: number; higherIsBetter: boolean }[] {
  return [
    { label: 'Força', left: left.overall, right: right.overall, higherIsBetter: true },
    { label: 'Idade', left: left.age, right: right.age, higherIsBetter: false },
    { label: 'Condição', left: left.fitness, right: right.fitness, higherIsBetter: true },
    ...Object.entries({ attack: 'Ataque', midfield: 'Meio-campo', defense: 'Defesa', goalkeeping: 'Goleiro', speed: 'Velocidade', passing: 'Passe', finishing: 'Finalização', stamina: 'Fôlego' }).map(([key, label]) => ({ label, left: left.attributes[key as keyof Player['attributes']], right: right.attributes[key as keyof Player['attributes']], higherIsBetter: true })),
    { label: 'Salário mensal', left: left.contract?.salary ?? 0, right: right.contract?.salary ?? 0, higherIsBetter: false },
    { label: 'Valor de mercado', left: left.marketValue, right: right.marketValue, higherIsBetter: false },
  ];
}
