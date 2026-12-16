import { useMemo, useState } from 'react';
import type { Player, Team } from '../../engine/models';
import { spendingRoom } from '../../engine/career/market';
import { worldTeams } from '../../engine/career/world';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/Panel';
import { careerOf, useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { currency } from '../utils';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import market from './Market.module.css';
import { MarketNegotiations, ReceivedOffers } from './MarketOffers';
import { MarketPlayer, marketWindow } from './MarketPlayer';
import { MarketSearch } from './MarketSearch';
import { YouthMarket } from './YouthMarket';

const marketTabs = [
  { label: 'Buscar jogadores', icon: 'search' },
  { label: 'Minhas negociações', icon: 'market' },
  { label: 'Propostas recebidas', icon: 'mail' },
  { label: 'Jovens Promessas', icon: 'academy' },
] as const;

export function Market({ team }: { team: Team }) {
  const state = useGameStore();
  const { league, otherLeague, extraLeague, additionalLeagues, settings, seed, selectedTeamId, season,
    lineup, finances, history, freeAgents, news, systems, source, currentRound } = state;
  const career = useMemo(() => careerOf(useGameStore.getState()), [league, otherLeague, extraLeague, additionalLeagues, settings,
    seed, selectedTeamId, season, lineup, finances, history, freeAgents, news, systems, source]);
  const clubs = useMemo(() => worldTeams(career), [league, otherLeague, extraLeague, additionalLeagues]);
  const byClub = useMemo(() => new Map(clubs.map((club) => [club.id, club])), [clubs]);
  const players = useMemo(() => new Map([...clubs.flatMap((club) => club.squad), ...freeAgents].map((player) => [player.id, player])), [clubs, freeAgents]);
  const selected = useUiStore((ui) => ui.marketSelected);
  const draft = useUiStore((ui) => ui.marketDraft);
  const [tab, setTab] = useState<(typeof marketTabs)[number]['label']>('Buscar jogadores');
  const [youthId, setYouthId] = useState<string>();
  const player = selected ? players.get(selected) : undefined;
  const draftPlayer = draft?.teamId === team.id && draft.season === season ? players.get(draft.playerId) : undefined;
  const currentDraft = draft && draftPlayer && draftPlayer.currentTeamId !== team.id ? { ...draft, player: draftPlayer } : undefined;
  const window = marketWindow(career, team, currentRound);
  const pending = systems.offers.filter((offer) => offer.status === 'pending').length;
  const loans = systems.loans.filter((loan) => loan.status === 'active' && (loan.fromId === team.id || loan.toId === team.id)).length;
  const close = () => useUiStore.setState({ marketSelected: null });
  const showPlayer = (candidate: Player) => useUiStore.setState({ marketSelected: candidate.id });

  return <div className={market.page}>
    <PageHeader eyebrow="NEGOCIAÇÕES E TRANSFERÊNCIAS" title="Mercado" description={`${team.name} · Janela ${window.open ? 'aberta' : 'fechada'} · ${window.period}`} />
    <div className={`${styles.metricGrid} ${market.metrics}`}>
      <StatCard label="Saldo disponível" value={currency(team.budget)} />
      <StatCard label="Verba com reserva salarial" value={currency(spendingRoom(team))} />
      <StatCard label="Propostas pendentes" value={pending} />
      <StatCard label="Empréstimos ativos" value={loans} />
    </div>
    <div className={`${views.tabs} ${views.marketTabs}`} role="group" aria-label="Seções do mercado">
      {marketTabs.map(({ label, icon }) => <button key={label} className={tab === label ? styles.primaryButton : styles.secondaryButton} aria-pressed={tab === label} onClick={() => { setYouthId(undefined); setTab(label); }}>
        <Icon name={icon} size={18} />{label}{label === 'Propostas recebidas' && pending > 0 && <span className={views.marketCount} aria-hidden="true">{pending}</span>}
      </button>)}
    </div>
    {tab === 'Buscar jogadores' && <MarketSearch career={career} team={team} clubs={clubs} players={players} open={window.open} round={currentRound} onPlayer={showPlayer}
      onYouth={(id) => { setYouthId(id); setTab('Jovens Promessas'); }} />}
    {tab === 'Propostas recebidas' && <ReceivedOffers career={career} team={team} clubs={byClub} players={players} round={currentRound} />}
    {tab === 'Minhas negociações' && <MarketNegotiations career={career} team={team} clubs={byClub} draft={currentDraft}
      onDraft={() => currentDraft && showPlayer(currentDraft.player)} onDiscard={() => useUiStore.setState({ marketDraft: null })} />}
    {tab === 'Jovens Promessas' && <YouthMarket career={career} initialPlayer={youthId} />}
    {player && <MarketPlayer key={player.id} career={career} team={team} player={player} club={byClub.get(player.currentTeamId ?? '')} players={players}
      round={currentRound} onClose={close} onComplete={() => { close(); setTab('Minhas negociações'); }} />}
  </div>;
}
