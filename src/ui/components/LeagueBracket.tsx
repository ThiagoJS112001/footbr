import type { League, Team } from '../../engine/models';
import { aggregateScore, fixturePhase, phaseNames, spanishPhase } from '../../engine/league/phases';
import { Panel } from './Panel';
import styles from '../App.module.css';

export function LeagueBracket({ league, selectedTeamId, teams }: { league: League; selectedTeamId: string; teams: ReadonlyMap<string, Team> }) {
  const spanish = spanishPhase(league);
  const stages = league.schedule.flatMap((round, i) => {
    if (round.leg !== 2) return [];
    const first = league.schedule[i - 1];
    const titles = [...new Set(round.matches.map((match) => fixturePhase(round, match)!))];
    return titles.map((title) => ({
      title, ties: round.matches.flatMap((match, index) => fixturePhase(round, match) === title
        ? [{ ida: first.matches[index], volta: match }] : []),
    }));
  });
  if (!stages.length) return null;
  const name = (id: string) => teams.get(id)?.name ?? 'A definir';
  return <Panel title="Chaveamento" icon="cup">
    <div className={styles.roundList}>
      {stages.map(({ title, ties }, index) => <details className={styles.roundCard} key={title} open={index === stages.length - 1}>
        <summary><strong>{title}</strong><span>{ties.length} {ties.length === 1 ? 'confronto' : 'confrontos'}</span></summary>
        <ul className={styles.compactList}>{ties.map(({ ida, volta }, tieIndex) => {
          const aggregate = aggregateScore(ida, volta);
          const score = (result: typeof ida.score) => result ? `${result.home}–${result.away}` : '×';
          return <li key={ida.id} className={[ida.homeTeamId, ida.awayTeamId].includes(selectedTeamId) ? styles.ownMatch : undefined}>
            <span><strong>{name(volta.homeTeamId)} × {name(volta.awayTeamId)}</strong>
              {spanish?.kind === 'ESP-3' && <small>Chave de acesso {title === phaseNames.semifinals ? Math.floor(tieIndex / 2) + 1 : tieIndex + 1}</small>}
              <small>Ida · {name(ida.homeTeamId)} {score(ida.score)} {name(ida.awayTeamId)}</small>
              <small>Volta · {name(volta.homeTeamId)} {score(volta.score)} {name(volta.awayTeamId)}</small>
              {aggregate && <small>Agregado · {score(aggregate)}{volta.penalties && ` · Pênaltis ${score(volta.penalties)}`}{volta.extraTime && ' · Prorrogação'}</small>}
              {volta.winnerTeamId && <small>{title === phaseNames.final ? spanish ? 'Promovido' : 'Campeão' : 'Classificado'} · {name(volta.winnerTeamId)}
                {volta.extraTime && aggregate?.home === aggregate?.away && ' · Melhor classificação na fase regular'}</small>}
            </span>
          </li>;
        })}</ul>
      </details>)}
    </div>
  </Panel>;
}
