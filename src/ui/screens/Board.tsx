import { ownTeam } from '../../engine/career/world';
import { careerOf, useGameStore } from '../store/gameStore';
import { PageHeader } from '../components/PageHeader';
import { Panel, StatCard } from '../components/Panel';
import { currency } from '../utils';
import styles from '../App.module.css';
import { clubProfile, profileInfo } from '../../engine/models/personality';
import { ContractRenewals } from './ContractRenewals';
import { boardGroup } from '../../engine/career/board';
import { seasonSeed } from '../../engine/career/career';
import { groupStandings } from '../../engine/league/phases';
import views from './ClubViews.module.css';

export function BoardScreen() {
  const state = useGameStore();
  const career = careerOf(state);
  const board = career.systems.board;
  const team = ownTeam(career);
  const group = boardGroup(career.league, team.id);
  const table = group ? groupStandings(career.league, group, seasonSeed(career)) : career.league.standings;
  const row = table.find((r) => r.teamId === team.id);
  return <><PageHeader eyebrow="CONFIANÇA E RESULTADOS" title="Diretoria" description={`${team.name} · ${board.status === 'active' ? 'Vínculo ativo' : 'Vínculo encerrado'}`} />
    <div className={styles.metricGrid}><StatCard label="Confiança da diretoria" value={`${board.confidence}%`} /><StatCard label="Meta na liga" value={row ? `Até ${board.targetPosition}º` : 'Disputar uma vaga na Série D'} />{row && <StatCard label="Posição atual" value={`${row.position}º`} detail={`${row.points} pontos em ${row.played} jogos`} />}<StatCard label="Saldo do clube" value={currency(team.budget)} /></div>
    <div className={views.boardPanels}>
    {board.status === 'active' && <ContractRenewals career={career} team={team} />}
    <div className={views.boardOverview}>
      <Panel title="Como a avaliação funciona" icon="board"><p className={styles.tableNote}>A primeira avaliação ocorre após oito rodadas no cargo; depois, a cada quatro rodadas. A diretoria compara os pontos por jogo com a meta e considera dívidas. Confiança em 15% ou menos encerra o vínculo. Uma campanha consistente recupera a confiança.</p></Panel>
      <Panel title={profileInfo[clubProfile(team)].label} icon="shield"><p className={styles.tableNote}>{profileInfo[clubProfile(team)].description}{clubProfile(team) === 'academy' ? ' Pelo menos 360 minutos de atletas sub-21 entre avaliações rendem 3 pontos extras de confiança.' : ''}</p></Panel>
      <Panel title="Avaliações recebidas" icon="history"><ul className={styles.compactList}>{[...board.reviews].reverse().map((review) => <li key={review.round}><span><strong>Rodada {review.round} · {review.confidence}% de confiança</strong><small>{review.note}</small></span></li>)}{!board.reviews.length && <li className={styles.muted}>A diretoria dará tempo para o seu trabalho começar.</li>}</ul></Panel>
    </div>
    {board.status === 'dismissed' && <div><button className={styles.secondaryButton} onClick={() => state.navigate('coach')}>Propostas para continuar sua carreira</button></div>}
    </div>
  </>;
}
