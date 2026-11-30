import type { League } from '../../engine/models';
import { useState } from 'react';
import { getTopScorers } from '../../engine/league';
import { careerOf, useGameStore } from '../store/gameStore';
import { ClubMetrics } from '../components/ClubMetrics';
import { Icon } from '../components/Icon';
import { StandingsTable } from '../components/StandingsTable';
import { PageHeader } from '../components/PageHeader';
import { padRound } from '../utils';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import { worldLeagues } from '../../engine/career/world';
import { countryOf, leagueCatalog } from '../../engine/career/leagueCatalog';

export function Standings({ league: own, selectedTeamId }: { league: League; selectedTeamId: string }) {
  const career = careerOf(useGameStore());
  const { season, settings } = career;
  const [divisionId, setDivisionId] = useState(own.id);
  const divisions = worldLeagues(career).sort((a, b) => settings ? leagueCatalog.findIndex((entry) => entry.id === a.id) - leagueCatalog.findIndex((entry) => entry.id === b.id) : a.teams[0].division - b.teams[0].division);
  const league = divisions.find((item) => item.id === divisionId) ?? own;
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
            <select value={league.id} onChange={(event) => setDivisionId(event.target.value)}>
              {divisions.map((item) => <option key={item.id} value={item.id}>{settings ? `${countryOf(item.teams[0].countryId).name} · ${item.name}` : `Divisão ${item.teams[0].division}`}</option>)}
            </select>
            <Icon name="chevron" size={16} />
          </span>
        </label>
        <span className={styles.pill}><Icon name="cup" size={16} />{league.name}</span>
        <span className={styles.pill}>Temporada {padRound(season)}</span>
      </div>
    </PageHeader>
    <ClubMetrics items={[
      { label: 'Rodada', value: `${round} de ${league.schedule.length}`, icon: 'lineup' },
      { label: 'Jogos disputados', value: finished.length, icon: 'calendar' },
      { label: 'Gols marcados', value: goals, icon: 'trend' },
      { label: 'Média de gols', value: (finished.length ? goals / finished.length : 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), icon: 'shield' },
    ]} />
    <div className={views.split}>
      <section className={`${styles.panel} ${views.surface} ${views.dense} ${views.standings}`}>
        <div className={styles.panelHeading}><h2><Icon name="cup" />Tabela do campeonato</h2></div>
        <StandingsTable league={league} selectedTeamId={selectedTeamId} />
        <div className={styles.panelHeading}><div className={styles.legend}>
          {(league.rules.promotionSpots > 0 || league.rules.qualificationSpots > 0) && <span><i className={styles.greenDot} />{league.rules.promotionSpots > 0 ? 'Acesso' : 'Classificação continental'}</span>}
          {league.rules.relegationSpots > 0 && <span><i className={styles.redDot} />Rebaixamento</span>}
        </div></div>
      </section>
      <aside className={views.stack}>
        <Ranking key={`goals-${league.id}`} title="Artilharia" unit="gol" entries={getTopScorers(league).map((player) => ({ id: player.playerId, name: player.playerName, value: player.goals }))} />
        <Ranking key={`assists-${league.id}`} title="Assistências" unit="assist." entries={[...assists].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ id, name: names.get(id) ?? 'Jogador', value }))} />
      </aside>
    </div>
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
