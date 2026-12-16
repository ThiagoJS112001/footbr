import type { Career } from '../../engine/career/career';
import { competitionTeams } from '../../engine/career/cup';
import { opponentReport } from '../../engine/career/insights';
import { nextManagedMatch } from '../../engine/career/progression';
import { worldLeagues } from '../../engine/career/world';
import { autoPickLineup, formationSlots, LineupUnavailableError } from '../../engine/league';
import type { Team } from '../../engine/models';
import { averageEffectiveOverall, formationLabel, postureLabels } from '../utils';
import { Icon } from './Icon';
import styles from '../screens/Lineup.module.css';

function estimatedStrength(team: Team) {
  try {
    const lineup = autoPickLineup(team, undefined, true);
    const players = new Map(team.squad.map((player) => [player.id, player]));
    return averageEffectiveOverall(lineup.starterIds.map((id) => players.get(id)), formationSlots(lineup.tactic.formation));
  } catch (error) {
    if (error instanceof LineupUnavailableError) return null;
    throw error;
  }
}

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const gameCount = (count: number) => `${count} ${count === 1 ? 'jogo' : 'jogos'}`;

export function OpponentReport({ career }: { career: Career }) {
  const { opponentId } = nextManagedMatch(career);
  const opponent = competitionTeams(career).find((team) => team.id === opponentId);
  if (!opponent) return null;
  const title = `Relatório do adversário — ${opponent.name}`;
  const league = worldLeagues(career).find((division) => division.teams.some((team) => team.id === opponent.id));
  const report = opponentReport((league?.schedule ?? []).flatMap((round) => round.matches), opponent.id);
  const { formations, postures, results, chances, shotTiming } = report;
  const resultCount = results.wins + results.draws + results.losses;
  const scoringStreak = resultCount >= 3 && results.gamesScored === resultCount;
  const concedingStreak = resultCount >= 3 && results.gamesConceded === resultCount;
  if (!report.registeredLineups && !resultCount && !chances.games) return <section className={styles.reportEmpty}>
    <h2><Icon name="search" size={18} />{title}</h2>
    <p>{league ? 'Os dados estarão disponíveis após os primeiros jogos de liga do adversário.' : 'Relatório disponível para adversários com partidas de liga registradas.'}</p>
  </section>;

  const strength = estimatedStrength(opponent);
  return <details className={styles.disclosure}>
    <summary><span><Icon name="search" size={18} />{title}</span><Icon name="chevron" size={17} className={styles.chevron} /></summary>
    <div className={styles.reportBody}>
      <p>Amostra recente · {gameCount(report.games)} de liga</p>
      <dl className={styles.reportFacts}>
        {formations.frequency > 0 && <div><dt>{formations.options.length > 1 ? 'Formações mais usadas' : 'Formação mais usada'}</dt>
          <dd>{formations.options.map(formationLabel).join(' / ')}</dd><dd>{formations.frequency} de {gameCount(report.registeredLineups)} com escalação{formations.options.length > 1 ? ' · cada' : ''}</dd></div>}
        {postures.frequency > 0 && <div><dt>{postures.options.length > 1 ? 'Posturas iniciais mais comuns' : 'Postura inicial mais comum'}</dt>
          <dd>{postures.options.map((style) => postureLabels[style]).join(' / ')}</dd><dd>{postures.frequency} de {gameCount(report.registeredPostures)} com postura{postures.options.length > 1 ? ' · cada' : ''}</dd></div>}
        {strength !== null && <div><dt>Força estimada</dt><dd>{strength}</dd><dd>Escalação automática atual, com compatibilidade por posição</dd></div>}
        {resultCount > 0 && <div><dt>Desempenho recente</dt><dd title="Vitórias, empates e derrotas">{results.wins} V · {results.draws} E · {results.losses} D</dd>
          <dd>Gols · {results.goalsFor} a favor · {results.goalsAgainst} contra</dd></div>}
        {chances.games > 0 && <div><dt>Produção ofensiva</dt><dd>{chances.shotsFor} finalizações</dd>
          <dd>{decimal.format(chances.xGFor / chances.games)} xG por jogo · {gameCount(chances.games)} com estatísticas</dd></div>}
        {chances.games > 0 && <div><dt>Exposição defensiva</dt><dd>{chances.shotsAgainst} finalizações cedidas</dd>
          <dd>{decimal.format(chances.xGAgainst / chances.games)} xG contra por jogo · {gameCount(chances.games)} com estatísticas</dd></div>}
      </dl>
      {scoringStreak && <p><strong>Ponto forte observado</strong> · Marcou em todos os {resultCount} jogos da amostra.</p>}
      {concedingStreak && <p><strong>Vulnerabilidade observada</strong> · Sofreu gols em todos os {resultCount} jogos da amostra.</p>}
      {report.registeredLineups > 0 && <p>Marcação inicial intensa em {report.intenseMarking} de {gameCount(report.registeredLineups)} com escalação.</p>}
      {shotTiming.games > 0 && <p>Finalizações por tempo em {gameCount(shotTiming.games)} com lances registrados · {shotTiming.firstHalf} no primeiro e {shotTiming.secondHalf} no segundo.</p>}
    </div>
  </details>;
}
