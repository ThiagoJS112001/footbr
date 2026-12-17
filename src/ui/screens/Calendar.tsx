import { useState } from 'react';
import type { League, Match } from '../../engine/models';
import { allCups, competitionTeams, managedCup, pendingCupRound } from '../../engine/career/cup';
import { ClubBadge } from '../components/ClubBadge';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { Panel } from '../components/Panel';
import { StandingsTable } from '../components/StandingsTable';
import { MatchRatingsDialog } from '../components/MatchRatingsDialog';
import { careerOf, useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { padRound, seasonDate } from '../utils';
import { CupBracket } from './Cup';
import { AwardArchive } from './Awards';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import { competitionYear, countries, careerDate, isSpanishLeague, leagueDefinition, regionalLeagueId, spanishEditionLabel, spanishReserveId } from '../../engine/career/leagueCatalog';
import { activeTeams, worldLeagues } from '../../engine/career/world';
import { cupDay } from '../../engine/career/cup';
import { groupStandings, phaseNames, regularPhaseRounds, serieCLeagueFormat, spanishPhase } from '../../engine/league/phases';
import { leagueSeed } from '../../engine/career/career';
import { LeagueBracket } from '../components/LeagueBracket';

const calendarViews = [
  { label: 'Próximos jogos', icon: 'calendar' },
  { label: 'Resultados', icon: 'trend' },
  { label: 'Por rodada', icon: 'standings' },
  { label: 'Premiações', icon: 'cup' },
] as const;

export function Calendar({ league, selectedTeamId, currentRound }: { league: League; selectedTeamId: string; currentRound: number }) {
  const onlyMine = useUiStore((state) => state.calendarOnlyMine);
  const state = useGameStore();
  const career = careerOf(state);
  const [competitionId, setCompetitionId] = useState(state.screen === 'cup' ? career.systems.cup.id : 'all');
  const [view, setView] = useState<(typeof calendarViews)[number]['label']>(state.screen === 'cup' ? 'Por rodada' : 'Próximos jogos');
  const [ratedMatchId, setRatedMatchId] = useState<string | null>(null);
  const [resultLimit, setResultLimit] = useState(10);
  const [roundLimit, setRoundLimit] = useState(16);
  const [country, setCountry] = useState('all');
  const [club, setClub] = useState('mine');
  const [edition, setEdition] = useState<number | null>(null);
  const [spainEdition, setSpainEdition] = useState<number | null>(null);
  const [group, setGroup] = useState('all');
  const season = edition ?? career.season;
  const spanish = !!career.settings?.spainYear && (country === 'ESP' || isSpanishLeague(competitionId));
  const spanishYear = spanish ? spainEdition ?? career.settings!.spainYear : undefined;
  const archived = spanish ? spanishYear !== career.settings!.spainYear : season !== career.season;
  const archive = (career.systems.calendarHistory ?? []).filter((entry) => spanish ? entry.startYear === spanishYear : entry.season === season);
  const divisions = career.settings ? worldLeagues(career) : [league];
  const selectedLeague = archived ? undefined : divisions.find(({ id }) => id === competitionId);
  const groups = [...(selectedLeague?.phases?.groups ?? []), ...(selectedLeague?.phases?.quadrangulars ?? [])];
  const groupFilter = groups.find(({ id }) => id === group);
  const groupIds = groupFilter && new Set(groupFilter.teamIds);
  const groupIsQuadrangular = groupFilter && selectedLeague?.phases?.quadrangulars?.includes(groupFilter);
  const ownGroup = league.phases?.groups.length && league.phases.groups.length > 1
    ? league.phases.groups.find(({ teamIds }) => teamIds.includes(selectedTeamId)) : undefined;
  const compactTable = ownGroup ? { ...league, standings: groupStandings(league, ownGroup, leagueSeed(career, league)) } : league;
  const stateCup = managedCup(career, 'state');
  const cups = allCups(career).filter((cup) => career.settings ? cup.status === 'active' : !career.systems.stateCups?.includes(cup) || cup === stateCup);
  const selectedCup = archived ? undefined : cups.find((cup) => cup.id === competitionId);
  const summaryCup = selectedCup ?? career.systems.cup;
  const cupRound = pendingCupRound(career, summaryCup);
  const teams = new Map(competitionTeams(career).map((team) => [team.id, team]));
  const guests = new Map(archive.flatMap((entry) => entry.guests ?? []).map(({ id, name }) => [id, name]));
  const playerNames = ratedMatchId ? new Map([
    ...career.systems.playerHistory.map((player) => [player.playerId, player.playerName] as const),
    ...career.systems.transfers.map((player) => [player.playerId, player.playerName] as const),
    ...[...teams.values()].flatMap((team) => team.squad).concat(career.freeAgents).map((player) => [player.id, player.name] as const),
  ]) : undefined;
  const isOwn = (match: Match) => match.homeTeamId === selectedTeamId || match.awayTeamId === selectedTeamId;
  const visible = (match: Match) => career.settings ? club === 'all' || (club === 'mine' ? isOwn(match) : match.homeTeamId === club || match.awayTeamId === club) : !onlyMine || isOwn(match);
  const leagueRounds = divisions.flatMap((division) => division.schedule.map((round) => ({
    key: `${division.id}-${round.round}`, week: round.round, dayOffset: 1, day: round.day, dateSeason: career.season,
    title: round.phase ? `${round.phase}${round.phase === phaseNames.semifinals && division.id === 'BR-D' ? ' e playoffs' : ''} · ${round.leg ? round.leg === 1 ? 'Ida' : 'Volta' : `Rodada ${padRound(round.round)}`}` : `Rodada ${padRound(round.round)}`, name: division.name,
    edition: spanishPhase(division)?.year,
    matches: division === selectedLeague && groupIds ? (groupIsQuadrangular ? round.phase === phaseNames.quadrangulars
      : round.round <= regularPhaseRounds(division) || !!spanishPhase(division))
      ? round.matches.filter(({ homeTeamId, awayTeamId }) => groupIds.has(homeTeamId) || !!spanishPhase(division) && groupIds.has(awayTeamId)) : [] : round.matches,
    cup: false, id: division.id, country: division.teams[0].countryId,
    turn: round.round <= regularPhaseRounds(division) && leagueDefinition(division.competitionId)?.legs === 1
      ? 'TURNO ÚNICO' : round.round <= regularPhaseRounds(division) / 2 ? 'TURNO' : 'RETURNO',
  })));
  const cupRounds = cups.flatMap((cup) => cup.rounds.map((round) => ({
    key: `${cup.id}-${round.round}`, week: round.afterRound, dayOffset: 5, day: career.settings ? cupDay(cup, round) : undefined, title: round.name, name: cup.name,
    dateSeason: career.season, edition: undefined,
    matches: round.matches, cup: true, id: cup.id, country: cup.id.startsWith('continental-') ? undefined : 'BR' as const, turn: '',
  })));
  const archivedRounds = archive.flatMap((entry) => entry.rounds.map((round) => ({
    key: `${entry.id}-${round.round}`, id: entry.id, day: round.day, week: round.round, dayOffset: 0, title: round.title, name: entry.name, country: entry.country,
    dateSeason: entry.season, edition: entry.startYear,
    cup: !leagueDefinition(entry.id), turn: '', matches: round.scores.map(([homeTeamId, awayTeamId, home, away, winnerTeamId, penaltiesHome, penaltiesAway], index): Match => ({
      id: `${entry.id}-${round.round}-${index}`, homeTeamId, awayTeamId, score: { home, away }, status: 'finished', events: [], statistics: null, homeLineup: null, awayLineup: null,
      winnerTeamId, extraTime: round.extraTime?.includes(index) ? true : undefined,
      penalties: penaltiesHome !== undefined && penaltiesAway !== undefined ? { home: penaltiesHome, away: penaltiesAway } : undefined,
    })),
  })));
  const rounds = (archived ? archivedRounds : [...leagueRounds, ...cupRounds]).filter((round) => (competitionId === 'all' || round.id === competitionId)
    && (country === 'all' || (round.country ?? 'SA') === country) && (!career.settings || round.matches.some(visible)))
    .sort((a, b) => career.settings ? a.day! - b.day! : a.week - b.week || a.dayOffset - b.dayOffset);
  const options = (archived ? archive : [...divisions.map((division) => ({ id: division.id, name: division.name, country: division.teams[0].countryId })),
    ...cups.map((cup) => ({ id: cup.id, name: cup.name, country: cup.id.startsWith('continental-') ? undefined : 'BR' }))])
    .filter((item) => country === 'all' || (item.country ?? 'SA') === country);
  const results = view === 'Resultados';
  const roundCards = rounds.filter((round) => !round.cup || round.matches.some(visible));
  const agenda = rounds.flatMap((round) => round.matches.filter((match) => visible(match) && (match.status === 'finished') === results)
    .map((match) => ({ match, round })));
  if (results) agenda.reverse();

  const renderMatch = (match: Match) => {
    const home = teams.get(match.homeTeamId);
    const away = teams.get(match.awayTeamId);
    const homeName = home?.name ?? guests.get(match.homeTeamId) ?? 'A definir';
    const awayName = away?.name ?? guests.get(match.awayTeamId) ?? 'A definir';
    const matchup = <>
      <span className={styles.calendarHome}>{homeName}<ClubBadge name={homeName} image={home?.identity?.facts.image} /></span>
      <strong className={styles.calendarScore} aria-label={match.score ? `Placar ${match.score.home} a ${match.score.away}` : 'Jogo a disputar'}>
        {match.score ? `${match.score.home} – ${match.score.away}` : '×'}{match.forfeitTeamIds?.length ? <small>W.O.</small> : null}
        {match.penalties && <small>Pên. {match.penalties.home}–{match.penalties.away}</small>}
        {match.extraTime && <small>Prorrogação</small>}
        {match.status === 'finished' && !archived && <small className={views.fixtureRatingLink}>Ver notas</small>}
      </strong>
      <span className={styles.calendarAway}><ClubBadge name={awayName} image={away?.identity?.facts.image} />{awayName}</span>
    </>;
    if (archived || match.status !== 'finished') return <div className={views.calendarMatch}>{matchup}</div>;
    return <button type="button" className={`${views.calendarMatch} ${views.ratedFixture}`} aria-haspopup="dialog"
      aria-label={`Notas da partida: ${home?.name} × ${away?.name}`} onClick={() => setRatedMatchId(match.id)}>
      {matchup}
    </button>;
  };

  const ratedMatch = ratedMatchId ? rounds.flatMap((round) => round.matches).find((match) => match.id === ratedMatchId) : undefined;
  return <>
    {ratedMatch && playerNames && <MatchRatingsDialog key={ratedMatch.id} match={ratedMatch} clubId={selectedTeamId}
      teams={teams} playerNames={playerNames} onClose={() => setRatedMatchId(null)} />}
    <PageHeader eyebrow="AGENDA DE JOGOS" title="Calendário" description="Acompanhe os próximos jogos, resultados e o andamento das competições." />
    <div className={views.calendarControls}>
      {career.settings && view !== 'Premiações' && <>
        {spanish ? <label className={styles.filterLabel}>Temporada<select value={spanishYear} onChange={(event) => {
          const year = Number(event.target.value); setSpainEdition(year === career.settings!.spainYear ? null : year);
          setResultLimit(10); setRoundLimit(16); setView(year === career.settings!.spainYear ? 'Próximos jogos' : 'Resultados');
        }}>
          {[...new Set([career.settings.spainYear!, ...(career.systems.calendarHistory ?? []).flatMap((entry) => entry.startYear ? [entry.startYear] : [])])]
            .sort((a, b) => b - a).map((year) => <option key={year} value={year}>{spanishEditionLabel(year)}</option>)}
        </select></label> : <label className={styles.filterLabel}>Temporada<select value={season} onChange={(event) => { const value = Number(event.target.value); setEdition(value === career.season ? null : value); setCompetitionId('all'); setResultLimit(10); setRoundLimit(16); setView(value === career.season ? 'Próximos jogos' : 'Resultados'); }}>
          {[...new Set([career.season, ...(career.systems.calendarHistory ?? []).map((item) => item.season)])].sort((a, b) => b - a).map((year) =>
            <option key={year} value={year}>{competitionYear(career.settings!, year) ? `Edição ${competitionYear(career.settings!, year)}` : `Temporada ${year}`}</option>)}
        </select></label>}
        <label className={styles.filterLabel}>País<select value={country} onChange={(event) => { setCountry(event.target.value); setCompetitionId('all'); setClub('all'); setSpainEdition(null); setResultLimit(10); setRoundLimit(16); }}>
          <option value="all">Todos os países</option>{Object.entries(countries).filter(([id]) => divisions.some((division) => division.teams[0].countryId === id)).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}
          {cups.some((cup) => cup.id.startsWith('continental-')) && <option value="SA">América do Sul</option>}
        </select></label>
        <label className={styles.filterLabel}>Clube<select value={club} onChange={(event) => { setClub(event.target.value); setResultLimit(10); setRoundLimit(16); }}>
          <option value="mine">Somente meu clube</option><option value="all">Todos os clubes</option>
          {activeTeams(career).filter((team) => country === 'all' || country === 'SA' && ['BR', 'ARG'].includes(team.countryId!) || country === team.countryId)
            .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select></label>
      </>}
      {view !== 'Premiações' && <label className={styles.filterLabel}>Competição
        <span className={views.competitionPicker}><Icon name="cup" size={19} /><select value={competitionId} onChange={(event) => { setCompetitionId(event.target.value); setGroup('all'); if (career.settings && event.target.value !== 'all') setClub('all'); setResultLimit(10); setRoundLimit(16); }}>
          <option value="all">Todas as competições</option>
          {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></span>
      </label>}
      {groups.length > 1 && view !== 'Premiações' && <label className={styles.filterLabel}>Grupo
        <select value={group} onChange={(event) => { setGroup(event.target.value); setResultLimit(10); setRoundLimit(16); }}>
          <option value="all">Todos os grupos e fases</option>
          {groups.map(({ id }) => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>}
      {!career.settings && view !== 'Premiações' && !(selectedCup && view === 'Por rodada') && <label className={styles.filterLabel}>Exibir jogos
        <select value={onlyMine ? 'mine' : 'all'} onChange={(event) => useUiStore.setState({ calendarOnlyMine: event.target.value === 'mine' })}>
          <option value="mine">Somente meu clube</option><option value="all">Todos os clubes</option>
        </select>
      </label>}
      <div className={views.calendarTabs} role="group" aria-label="Visualização do calendário">
        {calendarViews.map(({ label, icon }) => <button key={label} aria-pressed={view === label}
          className={view === label ? styles.primaryButton : styles.secondaryButton} onClick={() => setView(label)}><Icon name={icon} size={18} />{label}</button>)}
      </div>
    </div>
    {view === 'Premiações' ? <AwardArchive career={career} /> : <div className={`${views.split} ${views.calendarLayout}`}>
      <div className={views.stack}>
        {selectedLeague && serieCLeagueFormat(selectedLeague)?.provisional && <p role="status" className={styles.notice}>Configuração provisória da Série C no FootBR.</p>}
        {selectedLeague?.phases && !groupFilter && (view === 'Por rodada' || selectedLeague.id === 'BR-B')
          && <LeagueBracket league={selectedLeague} selectedTeamId={selectedTeamId} teams={teams} />}
        {view === 'Por rodada' ? selectedCup && (!career.settings || club === 'all') ? (
          <section aria-label={selectedCup.name} className={views.stack}><CupBracket career={career} cup={selectedCup} /></section>
        ) : (
          <div className={styles.roundList}>{roundCards.slice(0, career.settings ? roundLimit : roundCards.length).map((round) => {
            const finished = round.matches.every((match) => match.status === 'finished');
            const next = !round.cup && round.id === league.id && round.week === currentRound && !finished;
            return <details className={styles.roundCard} key={round.key} open={next || (round.cup && round.week === 0 && !finished)}>
              <summary><span><strong>{round.title}</strong><small>{career.settings ? `${round.name} · ${careerDate(career.settings, round.dateSeason, round.day!).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}` : round.cup ? round.name : round.turn}</small></span>
                <span className={finished ? styles.finishedTag : next ? styles.currentTag : styles.subtleTag}>{finished ? 'Concluída' : next ? 'Próxima rodada' : 'A disputar'}</span></summary>
              <ul>{round.matches.filter(visible).map((match) => <li key={match.id} className={`${views.calendarRoundGame} ${isOwn(match) ? styles.ownMatch : ''}`}>{renderMatch(match)}</li>)}</ul>
            </details>;
          })}{career.settings && roundCards.length > roundLimit && <button className={styles.secondaryButton} onClick={() => setRoundLimit(roundLimit + 16)}>Mostrar mais rodadas</button>}</div>
        ) : <Panel title={view} icon={results ? 'trend' : 'calendar'} className={views.surface}>
          {agenda.length ? <ul className={views.calendarAgenda}>{agenda.slice(0, results ? resultLimit : 10).map(({ match, round }) => (
            <li key={`${round.key}-${match.id}`}>
              <time>{career.settings ? careerDate(career.settings, round.dateSeason, round.day!).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : seasonDate(state.season, round.week, round.dayOffset, state.source?.seasons[0]?.year)}</time>
              <div className={views.calendarCompetition}><span className={round.cup ? styles.subtleTag : styles.pill}><Icon name="cup" size={14} />{round.name}</span><small>{round.title}{round.edition && ` · ${spanishEditionLabel(round.edition)}`}</small></div>
              {renderMatch(match)}
            </li>
          ))}</ul> : <p className={views.empty}>{results ? 'Nenhum resultado para esta seleção.' : 'Nenhum jogo a disputar nesta seleção.'}</p>}
          {results && agenda.length > resultLimit && <div className={styles.controls}><button className={styles.secondaryButton}
            onClick={() => setResultLimit(resultLimit + 10)}>Mostrar mais resultados</button></div>}
        </Panel>}
      </div>
      <aside className={views.stack}>
        {league.id !== regionalLeagueId && league.id !== spanishReserveId && <Panel title={ownGroup ? `${league.name} · ${ownGroup.id}` : league.name} icon="cup" className={`${views.surface} ${views.calendarStandings} ${views.dense}`}
          action={<button className={styles.textButton} onClick={() => state.navigate('standings')}>Ver classificação <Icon name="arrow" size={15} /></button>}>
          <StandingsTable league={compactTable} selectedTeamId={selectedTeamId} compact leaders={3} showRecord />
        </Panel>}
        {(!career.settings || !archived && summaryCup.status === 'active') && <Panel title={summaryCup.name} icon="cup" className={views.surface}
          action={<button className={styles.textButton} onClick={() => { setCompetitionId(summaryCup.id); setCountry('all'); setClub('all'); setView('Por rodada'); }}>Ver chaveamento <Icon name="arrow" size={15} /></button>}>
          <div className={views.empty}><Icon name="compare" size={32} /><strong>{summaryCup.championId ? `Campeão: ${teams.get(summaryCup.championId)?.name}`
            : summaryCup.status === 'deferred' ? 'A copa começa na próxima temporada.' : cupRound ? cupRound.name : 'Aguardando a próxima etapa'}</strong></div>
        </Panel>}
      </aside>
    </div>}
  </>;
}
