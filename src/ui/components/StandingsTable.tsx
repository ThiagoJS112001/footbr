import type { League, LeagueStanding } from '../../engine/models';
import { ClubBadge } from './ClubBadge';
import { DataTable } from './DataTable';
import type { Column } from './DataTable';
import styles from '../App.module.css';

export interface StandingZone {
  label: string;
  tone: 'qualified' | 'playoff' | 'relegated' | 'neutral';
}

export function StandingsTable({ league, selectedTeamId, compact = false, leaders = 5, showRecord = !compact, zoneFor }: {
  league: League; selectedTeamId: string; compact?: boolean; leaders?: number; showRecord?: boolean;
  zoneFor?: (row: LeagueStanding) => StandingZone;
}) {
  const teams = new Map(league.teams.map((team) => [team.id, team]));
  const tone = (row: LeagueStanding) => zoneFor?.(row).tone ?? (row.qualified ? 'qualified' : row.relegated ? 'relegated' : 'neutral');
  const classNames = {
    qualified: [styles.qualifiedPosition, styles.qualifiedRow], playoff: [styles.playoffPosition, styles.playoffRow],
    relegated: [styles.relegatedPosition, styles.relegatedRow], neutral: ['', ''],
  };
  const columns: Column<LeagueStanding>[] = [
    { id: 'position', label: '#', render: (row) => <span className={classNames[tone(row)][0]} title={zoneFor?.(row).label}>{row.position}
      {zoneFor && <span className="srOnly"> · {zoneFor(row).label}</span>}</span> },
    { id: 'club', label: 'Clube', render: (row) => <span className={styles.tableClub}><ClubBadge name={teams.get(row.teamId)!.name} image={teams.get(row.teamId)!.identity?.facts.image} /> <span>{teams.get(row.teamId)!.name}{row.teamId === selectedTeamId && <small className={styles.youTag}>VOCÊ</small>}</span></span> },
    { id: 'points', label: 'P', align: 'center', render: (row) => <strong>{row.points}</strong> },
    { id: 'played', label: 'J', align: 'center', render: (row) => row.played },
    ...(showRecord ? [
      { id: 'wins', label: 'V', align: 'center' as const, render: (row: LeagueStanding) => row.wins },
      { id: 'draws', label: 'E', align: 'center' as const, render: (row: LeagueStanding) => row.draws },
      { id: 'losses', label: 'D', align: 'center' as const, render: (row: LeagueStanding) => row.losses },
    ] : []),
    ...(!compact ? [
      { id: 'gf', label: 'GP', align: 'center' as const, render: (row: LeagueStanding) => row.goalsFor },
      { id: 'ga', label: 'GC', align: 'center' as const, render: (row: LeagueStanding) => row.goalsAgainst },
    ] : []),
    { id: 'gd', label: 'SG', align: 'center', render: (row) => row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference },
    ...(!compact ? [{ id: 'rate', label: '%', align: 'center' as const, render: (row: LeagueStanding) => `${row.played ? Math.round(row.points / (3 * row.played) * 100) : 0}%` }] : []),
  ];
  const rows = compact ? league.standings.filter((row) => row.position <= leaders || row.teamId === selectedTeamId) : league.standings;
  return <DataTable caption={compact ? 'Resumo da classificação' : 'Classificação completa'} rows={rows} columns={columns} getRowId={(row) => row.teamId} getRowClassName={(row) => `${classNames[tone(row)][1]} ${row.teamId === selectedTeamId ? styles.selectedRow : ''}`} />;
}
