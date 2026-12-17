import type { League, LeagueStanding } from '../../engine/models';
import { useState } from 'react';
import { getTopScorers } from '../../engine/league';
import { careerOf, useGameStore } from '../store/gameStore';
import { ClubMetrics } from '../components/ClubMetrics';
import { Icon } from '../components/Icon';
import { StandingsTable } from '../components/StandingsTable';
import type { StandingZone } from '../components/StandingsTable';
import { PageHeader } from '../components/PageHeader';
import { padRound } from '../utils';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import { worldLeagues } from '../../engine/career/world';
import { countryOf, playableLeagueCatalog, serieBPlayoffs, spanishEditionLabel } from '../../engine/career/leagueCatalog';
import { leagueSeed } from '../../engine/career/career';
import { projectedContinentalGroups } from '../../engine/career/cup';
import { groupStandings, leagueComplete, phaseNames, promotedClubs, regularPhaseRounds, serieCLeagueFormat, spanishPhase } from '../../engine/league/phases';
import { LeagueBracket } from '../components/LeagueBracket';
import { spanishEuropeanPlaces, spanishFormat } from '../../engine/career/spainRules';

const permanence: StandingZone = { label: 'Permanência', tone: 'neutral' };
const relegation: StandingZone = { label: 'Rebaixamento', tone: 'relegated' };
const directPromotion: StandingZone = { label: 'Acesso direto', tone: 'qualified' };
const playoffZone: StandingZone = { label: 'Zona de playoffs', tone: 'playoff' };
const playoffPromotion: StandingZone = { label: 'Acesso por playoff', tone: 'qualified' };
const zoneDots = { qualified: styles.greenDot, relegated: styles.redDot, playoff: styles.yellowDot, neutral: styles.grayDot };

export function Standings({ league: own, selectedTeamId }: { league: League; selectedTeamId: string }) {
  const career = careerOf(useGameStore());
  const { season, settings } = career;
  const [divisionId, setDivisionId] = useState(own.id);
  const [groupId, setGroupId] = useState('');
  const divisions = worldLeagues(career).sort((a, b) => settings ? playableLeagueCatalog.findIndex((entry) => entry.id === a.id) - playableLeagueCatalog.findIndex((entry) => entry.id === b.id) : a.teams[0].division - b.teams[0].division);
  const league = divisions.find((item) => item.id === divisionId) ?? divisions[0] ?? own;
  const serieC = serieCLeagueFormat(league);
  const groups = [...(league.phases && (league.phases.groups.length > 1 || serieC) ? league.phases.groups : []),
    ...(league.phases?.quadrangulars ?? [])];
  const group = groups.find((item) => item.id === groupId) ?? groups.find((item) => item.teamIds.includes(selectedTeamId)) ?? groups[0];
  const quadrangular = !!league.phases?.quadrangulars?.includes(group);
  const groupTeams = new Set(group?.teamIds);
  const table = group ? { ...league, teams: league.teams.filter((team) => groupTeams.has(team.id)),
    standings: groupStandings(league, group, leagueSeed(career, league), quadrangular) } : league;
  const spain = spanishPhase(league);
  const format = spain && spanishFormat(league.id, spain.year);
  const playoffEntrants = new Set(spain ? league.schedule.find((round) => round.phase === phaseNames.semifinals)?.matches.flatMap((match) => [match.homeTeamId, match.awayTeamId]) : []);
  const spainDirect = new Set(spain?.promoted?.slice(0, (format?.direct ?? 0) * (format?.groups ?? 0)));
  const spainPromoted = new Set(spain?.promoted);
  const spainRelegated = new Set(spain?.relegated);
  const european = spain?.kind === 'ESP-1' ? spanishEuropeanPlaces(spain.year) : [];
  const europeanZones = new Map(european.map(({ position, competition }): [number, StandingZone] =>
    [position, { label: `Vaga projetada · ${competition}`, tone: 'qualified' }]));
  const playoffPositions = new Set(serieBPlayoffs.pairings.flat().map((index) => index + 1));
  const confirmedPlayoffs = league.phases?.kind === 'BR-B' && leagueComplete(league);
  const promotions = new Set(confirmedPlayoffs ? promotedClubs(league) : []);
  const continental = settings?.pyramidVersion && league.id === 'BR-A' ? projectedContinentalGroups(career) : undefined;
  const continentalZones = new Map((continental ?? []).flatMap(({ name, teams }): [string, StandingZone][] =>
    teams.map((id) => [id, { label: `Vaga projetada · ${name}`, tone: 'qualified' }])));
  const zoneFor = spain && format ? (row: LeagueStanding) => {
    if (spain.relegated ? spainRelegated.has(row.teamId) : row.relegated) return relegation;
    if (spainDirect.has(row.teamId) || !spain.promoted && row.position <= format.direct) return directPromotion;
    if (spainPromoted.has(row.teamId)) return playoffPromotion;
    if (!leagueComplete(league) && (playoffEntrants.has(row.teamId) || !spain.promoted && format.direct > 0 && row.position <= format.direct + 4)) return playoffZone;
    return europeanZones.get(row.position) ?? permanence;
  } : league.phases?.kind === 'BR-B' ? (row: LeagueStanding) => {
    if (row.position <= serieBPlayoffs.directSpots) return directPromotion;
    if (row.relegated) return relegation;
    if (promotions.has(row.teamId)) return playoffPromotion;
    if (!confirmedPlayoffs && playoffPositions.has(row.position)) return playoffZone;
    return permanence;
  } : continental ? (row: LeagueStanding) => {
    const qualification = continentalZones.get(row.teamId);
    if (!row.relegated) return qualification ?? permanence;
    return qualification ? { ...relegation, label: `${relegation.label} · ${qualification.label}` } : relegation;
  } : undefined;
  const zoneLegend = spain ? [...new Map([...europeanZones.values()].map((zone) => [zone.label, zone])).values(),
    ...(format?.direct ? [directPromotion, leagueComplete(league) ? playoffPromotion : playoffZone] : []), permanence, relegation]
    : league.phases?.kind === 'BR-B' ? [directPromotion, confirmedPlayoffs ? playoffPromotion : playoffZone, permanence, relegation]
    .filter((zone) => zone !== relegation || league.rules.relegationSpots)
    : continental ? [...new Map([...continentalZones.values()].map((zone) => [zone.label, zone])).values(), permanence,
      ...(league.rules.relegationSpots ? [relegation] : [])] : undefined;
  const groupRounds = group && (quadrangular ? league.schedule.filter((entry) => entry.phase === phaseNames.quadrangulars)
    : league.schedule.slice(0, regularPhaseRounds(league)));
  const groupRound = groupRounds && (groupRounds.find((entry) => entry.matches.some((match) => match.status !== 'finished')) ?? groupRounds.at(-1));
  const clubs = new Map(table.teams.map((team) => [team.id, team.name]));
  const finished = league.schedule.flatMap((round) => round.matches.filter((m) => m.status === 'finished'));
  const round = league.schedule.find((r) => r.matches.some((m) => m.status !== 'finished'))?.round ?? league.schedule.length;
  const goals = finished.reduce((sum, m) => sum + (m.score?.home ?? 0) + (m.score?.away ?? 0), 0);
  const names = new Map(league.teams.flatMap((team) => team.squad.map((player) => [player.id, player.name] as const)));
  const assists = new Map<string, number>();
  for (const { events } of finished) {
    for (const event of events) {
      if (event.type === 'goal' && event.assistPlayerId) assists.set(event.assistPlayerId, (assists.get(event.assistPlayerId) ?? 0) + 1);
    }
  }
  return <>
    <PageHeader eyebrow="A DISPUTA PELO TÍTULO" title="Classificação" description="Acompanhe a tabela, a artilharia e o desempenho da liga.">
      <div className={views.filters}>
        <label className={views.divisionPicker}>
          <span className={views.divisionPickerLabel}>{settings ? 'Campeonato' : 'Divisão'}</span>
          <span className={views.divisionPickerControl}>
            <select value={league.id} onChange={(event) => { setDivisionId(event.target.value); setGroupId(''); }}>
              {divisions.map((item) => <option key={item.id} value={item.id}>{settings ? `${countryOf(item.teams[0].countryId).name} · ${item.name}` : `Divisão ${item.teams[0].division}`}</option>)}
            </select>
            <Icon name="chevron" size={16} />
          </span>
        </label>
        {groups.length > 1 && <label className={styles.filterLabel}>Grupo
          <select value={group?.id} onChange={(event) => setGroupId(event.target.value)}>
            {groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.id}</option>)}
          </select>
        </label>}
        <span className={styles.pill}><Icon name="cup" size={16} />{league.name}</span>
        <span className={styles.pill}>{spain ? spanishEditionLabel(spain.year) : league.phases ? `Edição ${league.phases.year}` : `Temporada ${padRound(season)}`}</span>
      </div>
    </PageHeader>
    {serieC?.provisional && <p role="status" className={styles.notice}>Fases decisivas e critérios de classificação em configuração provisória do FootBR.</p>}
    <ClubMetrics items={[
      { label: 'Rodada', value: `${round} de ${league.schedule.length}`, icon: 'lineup' },
      { label: 'Jogos disputados', value: finished.length, icon: 'calendar' },
      { label: 'Gols marcados', value: goals, icon: 'trend' },
      { label: 'Média de gols', value: (finished.length ? goals / finished.length : 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), icon: 'shield' },
    ]} />
    <div className={views.split}>
      <section className={`${styles.panel} ${views.surface} ${views.dense} ${views.standings}`}>
        <div className={styles.panelHeading}><h2><Icon name="cup" />{group ? `Classificação · ${group.id}` : 'Tabela do campeonato'}</h2></div>
        <StandingsTable league={table} selectedTeamId={selectedTeamId} zoneFor={zoneFor} />
        <div className={styles.panelHeading}><div className={styles.legend}>
          {zoneLegend ? zoneLegend.map(({ label, tone }) => <span key={label}><i className={zoneDots[tone]} />{label}</span>) : <>
          {(group?.advance || !group && (league.rules.promotionSpots || league.rules.qualificationSpots)) ? <span><i className={styles.greenDot} />
            {league.id === 'BR-D' ? 'Classificação para o mata-mata'
              : group && !quadrangular && serieC?.laterStages ? 'Classificação para os quadrangulares' : group || league.rules.promotionSpots ? 'Acesso' : 'Classificação continental'}</span> : null}
          {(group ? group.relegate : league.rules.relegationSpots) > 0 && <span><i className={styles.redDot} />Rebaixamento</span>}
          </>}
        </div></div>
      </section>
      <aside className={views.stack}>
        {groupRound && <section className={styles.panel}>
          <div className={styles.panelHeading}><h2><Icon name="calendar" />{group.id} · Rodada {groupRound.round}</h2></div>
          <ul className={styles.compactList}>{groupRound.matches.filter(({ homeTeamId }) => groupTeams.has(homeTeamId)).map((match) =>
            <li key={match.id} className={match.homeTeamId === selectedTeamId || match.awayTeamId === selectedTeamId ? styles.ownMatch : undefined}>
              {clubs.get(match.homeTeamId)} {match.score ? `${match.score.home}–${match.score.away}` : '×'} {clubs.get(match.awayTeamId)}
            </li>)}</ul>
          <button className={styles.textButton} onClick={() => useGameStore.getState().navigate('calendar')}>Ver calendário <Icon name="arrow" size={15} /></button>
        </section>}
        <Ranking key={`goals-${league.id}`} title="Artilharia" unit="gol" entries={getTopScorers(league).map((player) => ({ id: player.playerId, name: player.playerName, value: player.goals }))} />
        <Ranking key={`assists-${league.id}`} title="Assistências" unit="assist." entries={[...assists].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ id, name: names.get(id) ?? 'Jogador', value }))} />
      </aside>
    </div>
    {league.phases && <LeagueBracket league={league} selectedTeamId={selectedTeamId} teams={new Map(league.teams.map((team) => [team.id, team]))} />}
  </>;
}

function Ranking({ title, unit, entries }: { title: string; unit: string; entries: { id: string; name: string; value: number }[] }) {
  const [expanded, setExpanded] = useState(false);
  const rows = entries.length ? entries.slice(0, expanded ? entries.length : 3) : Array.from({ length: 3 }, (_, i) => ({ id: String(i), name: '—', value: 0 }));
  return <section className={`${styles.panel} ${views.surface}`}>
    <div className={styles.panelHeading}><h2><Icon name={unit === 'gol' ? 'target' : 'trend'} />{title}</h2>
      {entries.length > 3 && <button className={styles.textButton} aria-label={`${expanded ? 'Recolher' : 'Ver completa'} · ${title}`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Recolher' : 'Ver completa'} <Icon name="arrow" size={14} /></button>}
    </div>
    <ol className={views.ranking}>{rows.map((row, index) => <li key={row.id}><span>{index + 1}º</span><Icon name="user" size={16} /><span>{row.name}</span><strong>{row.value} {unit === 'gol' && row.value !== 1 ? 'gols' : unit}</strong></li>)}</ol>
  </section>;
}
