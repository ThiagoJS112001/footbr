import { useEffect, useMemo, useState } from 'react';
import type { League, MatchEvent, MatchStatistics, Team } from '../../engine/models';
import { managedRoundMatch } from '../../engine/league/season';
import { calculateStandings } from '../../engine/league/standings';
import { liveMatchStatistics } from '../../engine/simulation/simulateMatch';
import { seasonSeed } from '../../engine/career/career';
import { competitionTeams, cupDay, managedCup } from '../../engine/career/cup';
import { liveRoundScores, notableRoundEvent, recordedRoundScores, simultaneousCompetitions, type RoundScore } from '../../engine/career/liveRound';
import { nextManagedMatch, seasonComplete } from '../../engine/career/progression';
import { careerOf, useGameStore } from '../store/gameStore';
import { RoundReview } from '../components/RoundReview';
import { PageHeader } from '../components/PageHeader';
import { ClubBadge } from '../components/ClubBadge';
import { Panel } from '../components/Panel';
import { Icon } from '../components/Icon';
import { MatchTechnical } from './MatchTechnical';
import styles from '../App.module.css';
import css from './Match.module.css';

const speeds = [1, 2, 4, 8];
type ClubMap = ReadonlyMap<string, Team>;
type FixtureRow = RoundScore & { competition: string };

function teamName(clubs: ClubMap, id: string) { return clubs.get(id)?.name ?? 'Clube'; }
function isManaged(match: RoundScore, id: string) { return match.homeTeamId === id || match.awayTeamId === id; }
function scoreText({ score }: RoundScore) { return score ? `${score.home} – ${score.away}` : '—'; }
function kickoffTime(minute: number) {
  const hour = Math.floor(minute / 60) % 24;
  const time = `${String(hour).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  return minute >= 1440 ? `${time} do dia seguinte` : time;
}

function matchStatus(match: RoundScore) {
  if (match.status === 'scheduled') return match.kickoffMinute === undefined ? 'Agendado' : `Agendado · ${kickoffTime(match.kickoffMinute)}`;
  if (match.forfeitTeamIds?.length) return 'Encerrado · W.O.';
  if (match.status === 'finished') return match.penalties ? `Pên. ${match.penalties.home}–${match.penalties.away}` : 'Encerrado';
  return `${match.minute}′`;
}

function recentGoal(match: RoundScore) {
  if (match.status === 'scheduled' || !match.minute) return undefined;
  for (let i = match.events.length - 1; i >= 0 && match.events[i].minute >= match.minute - 2; i--) {
    if (match.events[i].type === 'goal') return match.events[i];
  }
}

function MatchList({ rows, clubs, managedId, activeId, select, live }: {
  rows: FixtureRow[]; clubs: ClubMap; managedId?: string; activeId?: string; select: (id: string) => void; live: boolean;
}) {
  const team = (id: string) => {
    const club = clubs.get(id);
    return <><ClubBadge name={teamName(clubs, id)} image={club?.identity?.facts.image} /><strong>{teamName(clubs, id)}</strong></>;
  };
  return <ul className={css.fixtures} aria-label={live ? 'Confrontos da rodada' : 'Resultados da rodada'} tabIndex={0}>
    {rows.map((match) => {
      const own = match.id === managedId;
      const goal = live ? recentGoal(match) : undefined;
      return <li key={match.id} className={css.fixture} data-managed={own} data-recent-goal={!!goal} data-status={match.status}>
        <button type="button" className={css.fixtureButton} onClick={() => select(match.id)} aria-pressed={match.id === activeId}
          aria-label={`${own ? 'Seu jogo · ' : ''}${teamName(clubs, match.homeTeamId)} ${scoreText(match)} ${teamName(clubs, match.awayTeamId)} · ${matchStatus(match)} · ${match.competition}`}>
          <span className={css.fixtureMeta}>{own && <span className={css.yourMatch}>Seu jogo</span>}<span>{match.competition}</span></span>
          <span className={css.fixtureHome}>{team(match.homeTeamId)}</span>
          <span className={css.fixtureScore}><strong>{scoreText(match)}</strong><small>{matchStatus(match)}</small>
            {goal && <span key={goal.minute} className={css.goalFlag}>Gol</span>}
          </span>
          <span className={css.fixtureAway}>{team(match.awayTeamId)}</span>
        </button>
      </li>;
    })}
  </ul>;
}

function MatchStats({ stats }: { stats: MatchStatistics }) {
  return <section className={`${styles.panel} ${css.stats}`} aria-label="Estatísticas da partida">
    <div className={css.possession}>
      <span>Posse de bola</span>
      <div><strong>{stats.home.possession}%</strong>
        <meter min={0} max={100} value={stats.home.possession} aria-label="Posse do mandante" />
        <strong>{stats.away.possession}%</strong>
      </div>
    </div>
    {([
      { key: 'shots', label: 'Finalizações', icon: 'target' },
      { key: 'shotsOnTarget', label: 'No alvo', icon: 'lineup' },
      { key: 'xG', label: 'xG', icon: 'trend' },
    ] as const).map(({ key, label, icon }) => <div key={key} className={css.stat}>
      <Icon name={icon} size={25} /><div><span>{label}</span>
        <strong>{key === 'xG' ? stats.home.xG.toFixed(2) : stats.home[key]} – {key === 'xG' ? stats.away.xG.toFixed(2) : stats.away[key]}</strong>
      </div>
    </div>)}
  </section>;
}

type FeedItem = { key: string; minute: number; text: string; detail?: string; kind: string };
function EventFeed({ label, items, empty }: { label: string; items: FeedItem[]; empty: string }) {
  return <ol className={css.timeline} tabIndex={items.length ? 0 : undefined} aria-label={label}>
    {items.map((event) => <li key={event.key} className={event.kind === 'yellow' ? css.yellow : event.kind === 'red' ? css.red : ''}>
      <strong>{event.minute}′</strong><Icon name={event.kind === 'goal' ? 'match' : event.kind === 'substitution' ? 'market' : event.kind === 'yellow' || event.kind === 'red' ? 'news' : 'target'} size={16} />
      <span><strong>{event.text}</strong>{event.detail && <small>{event.detail}</small>}</span>
    </li>)}
    {!items.length && <li className={css.emptyFeed}>{empty}</li>}
  </ol>;
}

function RecordedEventStats({ match }: { match: RoundScore }) {
  const count = (id: string, predicate: (event: MatchEvent) => boolean) =>
    match.events.filter((event) => event.teamId === id && predicate(event)).length;
  const items: { label: string; matches: (event: MatchEvent) => boolean }[] = [
    { label: 'Amarelos', matches: (event) => event.type === 'card' && event.card === 'yellow' },
    { label: 'Vermelhos', matches: (event) => event.type === 'card' && event.card === 'red' },
    { label: 'Substituições', matches: (event) => event.type === 'substitution' },
  ];
  return <div className={css.stats} aria-label="Estatísticas dos eventos registrados">
    {items.map(({ label, matches }) => <div className={css.stat} key={label}><div><span>{label}</span>
      <strong>{count(match.homeTeamId, matches)} – {count(match.awayTeamId, matches)}</strong>
    </div></div>)}
  </div>;
}

export function MatchScreen({ league, team }: { league: League; team: Team }) {
  const state = useGameStore();
  const { live, lastRound, lastCupRound, lastCompetition, liveCompetition, systems, paused, speed, tickMatch, togglePause, setSpeed,
    finishMatchNow, navigate } = state;
  const career = careerOf(state);
  const clubs = useMemo(() => new Map(competitionTeams(careerOf(useGameStore.getState())).map((club) => [club.id, club])),
    [league, state.otherLeague, state.extraLeague, state.additionalLeagues, systems.cup, systems.stateCups, systems.continentalCups]);
  const playerNames = useMemo(() => new Map([...clubs.values()].flatMap((club) => club.squad.map((p) => [p.id, p.name] as const))), [clubs]);
  const competition = live ? liveCompetition : lastCompetition;
  const cup = competition === 'league' ? undefined : managedCup(career, competition);
  const round = live?.round ?? (cup ? lastCupRound : lastRound);
  const cupStage = cup?.rounds.find((stage) => stage.round === round);
  const leagueStage = cup ? undefined : league.schedule.find((stage) => stage.round === round);
  const competitionId = cup?.id ?? league.id;
  const competitionName = cup?.name ?? league.name;
  const phase = cupStage?.name ?? `Rodada ${round}`;
  const day = cup && cupStage ? cupDay(cup, cupStage) : leagueStage?.day;
  const background = useMemo(() => simultaneousCompetitions(careerOf(useGameStore.getState()), day, competitionId),
    [clubs, day, competitionId, state.settings]);
  const [filter, setFilter] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [onlyHighlights, setOnlyHighlights] = useState(false);
  const running = !!live && !paused;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(tickMatch, 700 / speed);
    return () => window.clearInterval(timer);
  }, [running, speed, tickMatch]);

  const mainMatches = cupStage?.matches ?? leagueStage?.matches ?? [];
  const primary = live ? liveRoundScores(live) : recordedRoundScores(mainMatches);
  const own = primary.find((match) => isManaged(match, team.id));
  const session = live && managedRoundMatch(live, team.id);
  const technical = !!session && paused && session.minute < session.config.minutes;
  const interval = technical && session.minute === 45;
  const currentFilter = filter === 'all' || background.some((group) => group.id === filter) ? filter : '';
  const enabledGroups = background.filter((group) => currentFilter === 'all' || currentFilter === group.id);
  const recorded = new Map([...mainMatches, ...enabledGroups.flatMap(({ matches }) => matches)].map((match) => [match.id, match]));
  const mainRows = (currentFilter && currentFilter !== 'all' ? [] : primary.filter(({ id }) => id !== own?.id))
    .map((match) => ({ ...match, competition: competitionName }));
  const opening = live ? Math.min(...Object.values(live.kickoffs)) : undefined;
  const secondaryRows = enabledGroups.flatMap((group) =>
    recordedRoundScores(group.matches, live?.clock, opening).map((match) => ({ ...match, competition: group.name })));
  const rows = [...(own ? [{ ...own, competition: competitionName }] : []), ...mainRows, ...secondaryRows];
  const selected = rows.find((match) => match.id === selectedId) ?? rows[0];
  const selectedGame = live?.games.find((game) => game.id === selected?.id);
  const selectedStats = selected?.status === 'scheduled' ? null : selectedGame ? liveMatchStatistics(selectedGame)
    : selected?.status === 'finished' ? recorded.get(selected.id)?.statistics : null;

  if (!round) return <><PageHeader eyebrow="DIA DE JOGO" title="Partida" description="Prepare a escalação para acompanhar a próxima rodada." />
    <button className={styles.primaryButton} onClick={() => navigate('lineup')}>Preparar partida</button></>;

  const name = (id: string) => playerNames.get(id) ?? 'Jogador transferido';
  const describe = (event: MatchEvent) => event.type === 'goal' ? `Gol de ${event.playerName ?? name(event.playerId)}!`
    : event.type === 'card' ? `${event.card === 'red' ? 'Cartão vermelho' : 'Cartão amarelo'} · ${name(event.playerId)}`
      : event.type === 'injury' ? `Lesão · ${name(event.playerId)}` : `Sai ${name(event.playerOutId)}, entra ${name(event.playerInId)}`;
  const item = (event: MatchEvent, key: string): FeedItem => ({ key, minute: event.minute, text: describe(event),
    detail: teamName(clubs, event.teamId), kind: event.type === 'card' ? event.card : event.type });
  const commentary = session ? session.commentary : own && recorded.get(own.id)?.commentary;
  const ownEvents = [
    ...(own?.events ?? []).map((event, index) => item(event, `event-${index}`)),
    ...(onlyHighlights ? [] : (commentary ?? []).map((event, index) => ({ key: `call-${index}`, minute: event.minute, text: event.text, detail: teamName(clubs, event.teamId), kind: event.kind }))),
  ].sort((a, b) => b.minute - a.minute);
  const roundEvents = rows.filter((match) => match.id !== own?.id).flatMap((match) =>
    match.events.flatMap((event, index) => notableRoundEvent(event) ? [{ ...item(event, `${match.id}-${index}`),
      time: match.kickoff + event.minute, detail: `${teamName(clubs, event.teamId)} · ${match.competition}` }] : []))
    .sort((a, b) => b.time - a.time);
  const runningMinute = primary.find((match) => match.status === 'in-progress')?.minute;
  const minute = own?.status === 'in-progress' ? own.minute : runningMinute ?? own?.minute ?? 0;
  const timed = mainMatches.some((match) => match.kickoffMinute !== undefined);
  const phaseLabel = interval ? 'Intervalo' : paused ? 'Pausado'
    : own?.status === 'finished' ? 'Seu jogo encerrado' : minute < 45 ? '1º tempo' : '2º tempo';
  const complete = !live && seasonComplete(career);
  const next = !live && !complete ? nextManagedMatch(career) : undefined;
  const positionChanges = !live && competition === 'league' && leagueStage
    ? standingsChanges(league, leagueStage.round, seasonSeed(career)) : [];

  return <div className={css.screen}>
    <PageHeader eyebrow={competitionName} title={live ? 'Rodada ao Vivo' : 'Fim da Rodada'} description={phase}>
      {live && <div className={css.roundClock} aria-label="Relógio da rodada">
        <Icon name="clock" size={21} /><strong>{timed ? kickoffTime(live.clock) : `${minute}′`}</strong><span>{phaseLabel}</span>
        {timed && <small>{minute}′</small>}
      </div>}
    </PageHeader>
    {live && <div className={`${styles.panel} ${css.toolbar}`}>
      <button className={styles.primaryButton} onClick={togglePause} aria-keyshortcuts="Space"><Icon name={paused ? 'match' : 'clock'} size={18} />
        {interval ? 'Iniciar segundo tempo' : paused ? 'Retomar partida' : 'Pausar partida'}</button>
      {!paused && session && session.minute < session.config.minutes &&
        <button className={styles.secondaryButton} onClick={togglePause}><Icon name="target" size={18} />Modo Técnico</button>}
      <div className={css.speed} role="group" aria-label="Velocidade da partida"><span>Velocidade</span>
        <div>{speeds.map((value) => <button key={value} type="button" className={speed === value ? styles.primaryButton : styles.secondaryButton} aria-pressed={speed === value}
          aria-keyshortcuts={String(value)} onClick={() => setSpeed(value)}>{value}×</button>)}</div>
      </div>
      <button className={styles.secondaryButton} onClick={finishMatchNow}><Icon name="next" size={18} />Simular até o fim</button>
    </div>}

    {technical ? <MatchTechnical key={session.id} session={session} team={team} heading={interval ? 'Intervalo — 45 minutos' : 'Partida pausada'} /> : null}
    <div className={css.overview}>
      <Panel title={live ? 'Jogos da rodada' : 'Resultados da rodada'} icon="cup" className={css.matchBoard}
        action={background.length > 0 && <label className={styles.filterLabel}>Competição
          <select value={currentFilter} onChange={(event) => { setFilter(event.target.value); setSelectedId(''); }}>
            <option value="">{competitionName}</option>
            <option value="all">Todas do dia</option>
            {background.map((group) => <option key={group.id} value={group.id}>{group.name} · {group.stage}</option>)}
          </select>
        </label>}>
        <MatchList rows={rows} clubs={clubs} managedId={own?.id} activeId={selected?.id} select={setSelectedId} live={!!live} />
      </Panel>
      <div className={css.feeds}>
        <Panel title="Lances do seu jogo" icon="news" action={<label className={styles.highlightFilter}><input type="checkbox" checked={onlyHighlights}
          onChange={(event) => setOnlyHighlights(event.target.checked)} />Só lances principais</label>}>
          <EventFeed label="Lances da partida" items={ownEvents} empty={own?.forfeitTeamIds?.length ? 'Partida decidida por W.O.' : 'Nenhum lance registrado.'} />
        </Panel>
        {rows.some((match) => match.id !== own?.id) && <Panel title="Acontecimentos da rodada" icon="target">
          <EventFeed label="Eventos dos outros jogos" items={roundEvents} empty="Nenhum acontecimento registrado nos outros jogos." />
        </Panel>}
        {selected && <Panel title="Detalhes do confronto" icon="trend" className={css.matchDetails}>
          <p className={css.detailsLabel}>{teamName(clubs, selected.homeTeamId)} × {teamName(clubs, selected.awayTeamId)}</p>
          {selected.winnerTeamId && <p className={css.detailsLabel}>Classificado: {teamName(clubs, selected.winnerTeamId)}</p>}
          {selectedStats ? <MatchStats stats={selectedStats} /> : selected.status === 'in-progress' ? <>
            <RecordedEventStats match={selected} />
            <p className={styles.tableNote}>Posse, finalizações e xG ficam disponíveis ao final deste confronto.</p>
          </> : <p className={styles.tableNote}>
            {selected.status === 'scheduled' ? 'As estatísticas aparecem após o início.' : selected.forfeitTeamIds?.length ? 'Partida decidida por W.O.' : 'Estatísticas indisponíveis neste confronto.'}</p>}
          {selected.id !== own?.id && selected.events.length > 0 && <details className={css.selectedEvents}>
            <summary>Lances registrados</summary>
            <EventFeed label="Lances do confronto selecionado" items={selected.events.map((event, index) => item(event, String(index))).reverse()} empty="Nenhum lance registrado." />
          </details>}
        </Panel>}
      </div>
    </div>
    {!live && <>
      {competition === 'league' && <Panel title="Classificação após a rodada" icon="standings">
        {positionChanges.length ? <ul className={css.outcomes}>{positionChanges.map(({ row, difference }) => <li key={row.teamId} data-managed={row.teamId === team.id}>
          <strong>{row.position}º</strong><span>{teamName(clubs, row.teamId)}</span>
          <span>{row.points} pts</span><span>{difference > 0 ? `Subiu ${difference}` : `Caiu ${-difference}`}</span>
        </li>)}</ul> : <p className={styles.tableNote}>As posições foram mantidas.</p>}
      </Panel>}
      <RoundScorers rows={primary} names={playerNames} clubs={clubs} />
      <RoundReview />
      <div className={`${styles.panel} ${css.toolbar}`}>
        {next?.opponentId && <p className={css.nextMatch}><strong>Próximo compromisso</strong>{teamName(clubs, next.opponentId)} · {next.cup?.cup.name ?? league.name}</p>}
        <button className={styles.primaryButton} disabled={complete || systems.board.status === 'dismissed'} onClick={() => navigate('lineup')}>Preparar próximo jogo</button>
        <button className={styles.secondaryButton} onClick={() => navigate(complete ? 'awards' : 'dashboard')}>{complete ? 'Ver premiações da temporada' : 'Próxima rodada'}</button>
      </div>
    </>}
  </div>;
}

function standingsChanges(league: League, round: number, seed: number) {
  const before = calculateStandings({ ...league, schedule: league.schedule.filter((stage) => stage.round < round) }, seed);
  const after = calculateStandings({ ...league, schedule: league.schedule.filter((stage) => stage.round <= round) }, seed);
  const positions = new Map(before.map((row) => [row.teamId, row.position]));
  return after.flatMap((row) => {
    const difference = (positions.get(row.teamId) ?? row.position) - row.position;
    return difference ? [{ row, difference }] : [];
  });
}

function RoundScorers({ rows, names, clubs }: { rows: RoundScore[]; names: ReadonlyMap<string, string>; clubs: ClubMap }) {
  const goals = new Map<string, { id: string; name: string; teamId: string; count: number }>();
  for (const match of rows) for (const event of match.events) if (event.type === 'goal') {
    const scorer = goals.get(event.playerId) ?? { id: event.playerId, name: event.playerName ?? names.get(event.playerId) ?? 'Jogador transferido', teamId: event.teamId, count: 0 };
    scorer.count++;
    goals.set(scorer.id, scorer);
  }
  const best = Math.max(0, ...[...goals.values()].map(({ count }) => count));
  return best > 0 ? <Panel title="Artilheiros da rodada" icon="target">
    <ul className={css.outcomes}>{[...goals.values()].filter(({ count }) => count === best).map(({ id, name, teamId, count }) => <li key={id}>
      <strong>{count} {count === 1 ? 'gol' : 'gols'}</strong><span>{name}</span><span>{teamName(clubs, teamId)}</span>
    </li>)}</ul>
  </Panel> : null;
}
