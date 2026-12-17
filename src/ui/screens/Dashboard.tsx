import { Smile, Zap } from 'lucide-react';
import type { League, Team } from '../../engine/models';
import { careerOf, useGameStore } from '../store/gameStore';
import { hasLineupAbsences, nextManagedMatch, seasonComplete } from '../../engine/career/progression';
import { signedSponsor, needsSeasonSponsor, seasonSponsorMessage } from '../../engine/career/sponsors';
import { coachSuspended } from '../../engine/career/coach';
import { competitionTeams, cupDay } from '../../engine/career/cup';
import { careerDate, leagueDefinition, regionalLeagueId, spanishEditionLabel, spanishReserveId } from '../../engine/career/leagueCatalog';
import { fixturePhase, leagueChampions, promotedClubs, spanishPhase } from '../../engine/league/phases';
import { RoundReview } from '../components/RoundReview';
import { averageOverall, formationLabel, padRound, seasonDate } from '../utils';
import { ClubBadge } from '../components/ClubBadge';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { Panel } from '../components/Panel';
import styles from '../App.module.css';
import { autoPickLineup } from '../../engine/league';
import { clubProfile, profileInfo } from '../../engine/models/personality';
import { rivalryBetween } from '../../engine/career/stories';
import { TacticalPitch } from '../components/TacticalPitch';
import overview from './Dashboard.module.css';

export function Dashboard({ league, team }: { league: League; team: Team }) {
  const state = useGameStore();
  const { currentRound, season, isAdvancing, navigate, news, systems } = state;
  const career = careerOf(state);
  let readyLineup = state.lineup;
  try { readyLineup ??= autoPickLineup(team, undefined, true); } catch { /* Os avisos explicam a falta de escalação. */ }
  const tactic = readyLineup?.tactic ?? team.defaultTactic;
  const coachIsSuspended = coachSuspended(career);
  const disabled = isAdvancing || systems.board.status === 'dismissed' || coachIsSuspended;
  const needsSponsor = needsSeasonSponsor(career);
  const needsLineup = hasLineupAbsences(career);
  const profile = profileInfo[clubProfile(team)];
  const { cup: cupEvent, round: nextRound } = nextManagedMatch(career);
  const cup = cupEvent?.round;
  const standing = league.standings.find((row) => row.teamId === team.id);
  const pending = cup ? undefined : league.schedule.find((round) => round === nextRound);
  const fixtureDay = cupEvent ? cupDay(cupEvent.cup, cupEvent.round) : pending?.day;
  const nextMatch = (cup?.matches ?? pending?.matches)?.find((match) => match.homeTeamId === team.id || match.awayTeamId === team.id);
  const clubs = competitionTeams(career);
  const homeTeam = clubs.find((club) => club.id === nextMatch?.homeTeamId);
  const awayTeam = clubs.find((club) => club.id === nextMatch?.awayTeamId);
  const waiting = !!career.settings && !cup && !pending;
  const complete = seasonComplete(career);
  const regional = league.id === regionalLeagueId;
  const spanishBackground = league.id === spanishReserveId;
  const spanish = spanishPhase(league);
  const group = league.phases?.groups.find((item) => item.teamIds.includes(team.id));
  const spanishGroup = spanish?.groups.length === 2 ? group : undefined;
  const championId = complete && leagueChampions(league).find((id) => !spanishGroup || spanishGroup.teamIds.includes(id));
  const champion = championId ? league.teams.find(({ id }) => id === championId) : undefined;
  const lastLeagueRound = league.phases && [...league.schedule].reverse().find((round) => round.matches.some((match) =>
    match.status === 'finished' && (match.homeTeamId === team.id || match.awayTeamId === team.id)));
  const lastMatch = lastLeagueRound && lastLeagueRound.matches.find((match) => match.homeTeamId === team.id || match.awayTeamId === team.id);
  const phase = pending && nextMatch ? fixturePhase(pending, nextMatch)
    : lastLeagueRound && lastMatch ? fixturePhase(lastLeagueRound, lastMatch) : undefined;
  const singleLeg = leagueDefinition(league.competitionId)?.legs === 1;
  const condition = Math.round(team.squad.reduce((sum, player) => sum + player.fitness, 0) / team.squad.length);
  const morale = Math.round(team.squad.reduce((sum, player) => sum + player.morale, 0) / team.squad.length);
  const expiring = team.squad.filter((p) => p.contract?.yearsRemaining === 1);
  const fit = team.squad.filter((p) => !p.injury && !p.discipline.suspendedMatches && p.fitness >= 70).length;
  const injured = team.squad.filter((p) => p.injury).length;
  const suspended = team.squad.filter((p) => !p.injury && p.discipline.suspendedMatches).length;
  const objective = `Terminar até o ${systems.board.targetPosition}º lugar`;
  const offers = systems.offers.filter((o) => o.status === 'pending').length;
  const link = (label: string, action: () => void) => <button className={styles.textButton} onClick={action}>{label}<Icon name="next" size={16} /></button>;
  const updates = [
    ...news.slice(0, 1).map((headline) => ({ headline, detail: 'Bastidores do clube', kind: 'club' })),
    { headline: expiring.length ? `${expiring.length} contrato(s) na reta final` : `${fit} jogadores prontos para entrar em campo`, detail: expiring.length ? 'Confira as renovações no elenco' : 'Acompanhe a condição dos atletas', kind: 'squad' },
    ...(champion ? [{ headline: `${champion.name} conquista a liga`, detail: 'Confira a classificação final', kind: 'stadium' }]
      : group && phase ? [{ headline: phase, detail: group.id, kind: 'stadium' }] : []),
  ];
  return <>
    <div className={styles.clubHero}>
      <PageHeader eyebrow={`${league.name} · ${spanish ? spanishEditionLabel(spanish.year) : `TEMPORADA ${padRound(season)}`}`} title="Central do Clube" description="Visão geral do clube, próxima partida, desempenho, elenco e principais atualizações." />
    </div>
    {systems.board.status === 'active' && !signedSponsor(career, team.id) && <div className={styles.notice}>
      {needsSponsor ? seasonSponsorMessage : 'Três propostas de patrocínio estão disponíveis.'} <button className={styles.textButton} onClick={() => navigate('finances')}>Comparar patrocinadores</button>
    </div>}
    {complete && <section role="status" className={styles.seasonEnd}><Icon name="standings" size={30} /><div><h2>Temporada encerrada</h2>
      {champion && standing && <p>{spanishGroup ? `Campeão do ${spanishGroup.id}` : 'Campeão'} · <strong>{champion.name}</strong>. Seu clube terminou em {standing.position}º lugar.</p>}
      <button className={styles.primaryButton} onClick={() => navigate('awards')}>Ver premiações da temporada</button></div></section>}
    {regional && <div className={styles.notice}>Seu clube disputa uma vaga na próxima Série D pelo processo anual de classificação. Você pode seguir no cargo ou consultar propostas de outros clubes.
      <button className={styles.textButton} onClick={() => navigate('coach')}>Ver propostas de emprego</button></div>}
    {spanishBackground && <div className={styles.notice}>O clube pode voltar à Primera Federación pela simulação anual das divisões inferiores.
      <button className={styles.textButton} onClick={() => navigate('coach')}>Ver propostas de emprego</button></div>}
    {league.id === 'BR-D' && promotedClubs(league).includes(team.id) && <p role="status" className={styles.notice}>Acesso à Série C garantido.</p>}
    {spanish && promotedClubs(league).includes(team.id) && <p role="status" className={styles.notice}>
      Acesso {league.id === 'ESP-2' ? 'à LaLiga' : 'à Segunda División'} garantido.</p>}
    <div className={overview.top}>
        <Panel title="Próxima Partida" icon="cup" className={overview.fixture}>
          {nextMatch && homeTeam && awayTeam ? <>
            <p className={styles.matchMeta}>{cup ? `${cupEvent?.cup.name} · ${cup.name}` : `${league.name} · ${phase ?? (singleLeg ? 'Turno único' : currentRound <= league.schedule.length / 2 ? 'Turno' : 'Returno')}`}
              {pending?.leg && ` · ${pending.leg === 1 ? 'Ida' : 'Volta'}`}</p>
            {rivalryBetween(career, homeTeam.id, awayTeam.id) && <p className={styles.derbyTag}>DIA DE CLÁSSICO · {rivalryBetween(career, homeTeam.id, awayTeam.id)!.reason}</p>}
            <div className={`${styles.matchup} ${overview.matchup}`}><div><ClubBadge name={homeTeam.name} image={homeTeam.identity?.facts.image} size="large" /><strong>{homeTeam.name}</strong></div><span className={styles.versus}>×</span><div><ClubBadge name={awayTeam.name} image={awayTeam.identity?.facts.image} size="large" /><strong>{awayTeam.name}</strong></div></div>
            <div className={`${styles.fixtureDetails} ${overview.fixtureDetails}`}><span><Icon name="calendar" size={16} />{career.settings && fixtureDay !== undefined ? careerDate(career.settings, season, fixtureDay).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : seasonDate(season, cup?.afterRound ?? currentRound, cup ? 5 : true, state.source?.seasons[0]?.year)}</span><span><Icon name="stadium" size={16} />{homeTeam.city}</span></div>
          </> : <div className={styles.finishedMessage}>{complete ? 'Mais uma temporada entrou para a história.' : regional ? 'Preparação e mercado durante o calendário nacional.'
            : waiting ? `${phase ? `Última fase disputada: ${phase}. ` : ''}Seu clube está de folga. Outros campeonatos seguem em disputa.` : 'Seu clube folga nesta rodada.'}</div>}
          {coachIsSuspended && <div className={styles.controls}><button className={styles.secondaryButton} onClick={() => navigate('coach')}>Acompanhar suspensão</button></div>}
          {!complete && <div className={overview.matchActions}>
            {!waiting && <button className={styles.secondaryButton} disabled={disabled} onClick={() => navigate('lineup')}><Icon name="calendar" size={18} /> Preparar partida</button>}
            <button className={styles.primaryButton} disabled={disabled || needsSponsor && !waiting} aria-keyshortcuts="J" title="Atalho J" onClick={() => needsLineup && !waiting ? navigate('lineup') : void state.advanceRound()}><Icon name="match" size={18} /> {isAdvancing ? 'Simulando…' : waiting ? 'Avançar calendário' : 'Jogar rodada'}</button>
            {!waiting && <button className={styles.secondaryButton} disabled={disabled || needsSponsor} onClick={() => needsLineup ? navigate('lineup') : state.kickOff()}><Icon name="trend" size={18} /> Acompanhar ao vivo</button>}
            {career.settings && (regional || spanishBackground || fixtureDay !== undefined && fixtureDay - career.settings.day > 7) && <button className={styles.secondaryButton} disabled={disabled} onClick={() => void state.advanceCalendarWeek()}>Avançar uma semana</button>}
          </div>}
        </Panel>
        <div className={overview.squadOverview}>
          <dl className={overview.metrics}>
            <div><Icon name="lineup" /><dt>Formação</dt><dd>{formationLabel(tactic.formation)}</dd></div>
            <div><Zap aria-hidden="true" /><dt>Força média</dt><dd>{Math.round(averageOverall(team))}</dd></div>
            <div><Icon name="squad" /><dt>Condição do elenco</dt><dd>{condition}%</dd></div>
            <div><Smile aria-hidden="true" /><dt>Moral</dt><dd>{morale}%</dd></div>
          </dl>
          <Panel title="Resumo do Elenco" icon="squad" className={overview.squad}>
            <div className={overview.squadBody}>
              <TacticalPitch formation={tactic.formation} variant="overview" />
              <div>
                <ul className={overview.squadList}>
                  <li><Icon name="check" /> {readyLineup?.starterIds.length ?? 0} titulares confirmados</li>
                  <li><Icon name="squad" /> {readyLineup?.substituteIds.length ?? 0} reservas disponíveis</li>
                  <li><Icon name="condition" /> {injured} {injured === 1 ? 'lesionado' : 'lesionados'}</li>
                  {suspended > 0 && <li><Icon name="shield" /> {suspended} {suspended === 1 ? 'suspenso' : 'suspensos'}</li>}
                </ul>
                <button className={overview.outline} onClick={() => navigate('lineup')}>Ver escalação <Icon name="arrow" size={18} /></button>
              </div>
            </div>
          </Panel>
        </div>
    </div>
    <div className={overview.lower}>
        <div className={overview.roundSummary}>
          {systems.lastSummary?.teamId === team.id ? <RoundReview compact /> : <Panel title="Resumo da rodada" icon="history">
            <p className={styles.tableNote}>O resumo aparece após a primeira partida.</p>
          </Panel>}
        </div>
        <Panel title="Notícias do Clube" icon="news">
          <ul className={overview.news}>{updates.map((item) => <li key={item.kind}>
            <button onClick={() => navigate(item.kind === 'club' ? 'history' : item.kind === 'squad' ? 'squad' : champion ? 'standings' : 'calendar')}>
              <span className={overview.newsIcon}><Icon name={item.kind === 'club' ? 'cup' : item.kind === 'squad' ? 'shirt' : 'calendar'} size={25} /></span>
              <span><strong>{item.headline}</strong><small>{item.detail}</small></span>
              <Icon name="next" size={18} />
            </button>
          </li>)}</ul>
        </Panel>
        <div className={overview.side}>
          <Panel title="Mercado / Propostas" icon="market">
            <div className={overview.sideBody}>
              <p className={overview.offer}><Icon name="market" size={20} /> {offers > 0 ? `${offers} proposta(s) para seus jogadores.` : 'Nenhuma proposta pendente.'}</p>
              <button className={overview.outline} onClick={() => navigate('market')}>Abrir mercado <Icon name="arrow" size={18} /></button>
            </div>
          </Panel>
          <Panel title="Objetivos da Diretoria" icon="target">
            <div className={overview.sideBody}>
              <ul className={overview.squadList}>
                <li><Icon name="target" size={18} /> {regional ? 'Conquistar vaga na Série D' : `${objective} na Divisão ${team.division}`}</li>
                {standing && !league.phases?.groups.length && <li><Icon name="standings" size={18} /> Atual: {standing.position}º lugar · {standing.points} pontos</li>}
                {group && <li><Icon name="standings" size={18} /> {group.id} · {phase ?? 'Fase de grupos'}</li>}
              </ul>
              {link(`Diretoria: ${systems.board.confidence}% de confiança`, () => navigate('board'))}
            </div>
          </Panel>
        </div>
    </div>
    <div className={styles.clubIdentity}><span className={styles.traitBadge}>{profile.label}</span><span>{profile.description}</span></div>
  </>;
}
