import { useMemo, useState } from 'react';
import { tradeOpen, transferRound, type Career } from '../../engine/career/career';
import type { TransferOffer } from '../../engine/career/types';
import type { Player, Team } from '../../engine/models';
import { ClubBadge } from '../components/ClubBadge';
import { DataTable } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { Level } from '../components/ClubMetrics';
import { Panel } from '../components/Panel';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useGameStore } from '../store/gameStore';
import type { MarketDraft } from '../store/uiStore';
import { currency, positionLabels } from '../utils';
import { MarketDrawer } from './MarketDrawer';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import market from './Market.module.css';

const offerStatus = { pending: 'Pendente', accepted: 'Aceita', rejected: 'Recusada', expired: 'Expirada' };

export function ReceivedOffers({ career, team, clubs, players, round }: {
  career: Career; team: Team; clubs: Map<string, Team>; players: Map<string, Player>; round: number;
}) {
  const [status, setStatus] = useState<TransferOffer['status'] | 'all'>('pending');
  const [selected, setSelected] = useState<string>();
  const offer = career.systems.offers.find((item) => item.id === selected);
  const now = transferRound(career, round);
  const windowOpen = tradeOpen(career, round);
  const period = career.settings ? 'Semana' : 'Rodada';
  const rows = useMemo(() => career.systems.offers.filter((item) => status === 'all' || item.status === status)
    .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')
      || (a.status === 'pending' && b.status === 'pending' ? a.expiresRound - b.expiresRound : b.season - a.season || b.round - a.round)), [career.systems.offers, status]);
  const canRespond = offer?.status === 'pending' && career.systems.board.status === 'active' && offer.season === career.season
    && now <= offer.expiresRound && windowOpen && team.squad.some((player) => player.id === offer.playerId);
  return <>
    <Panel title="Propostas recebidas" icon="mail" className={`${views.surface} ${views.dense} ${views.marketOffers}`}
      action={<label className={styles.filterLabel}>Status<select value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
        <option value="all">Todas</option>{Object.entries(offerStatus).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>}>
      {rows.length ? <DataTable key={status} caption="Propostas recebidas" rows={rows} pageSize={10} getRowId={(row) => row.id} scrollClassName={market.transactionTable}
        columns={[
          { id: 'player', label: 'Jogador', sortValue: (row) => row.playerName, render: (row) => <span className={views.marketIdentity}>
            <PlayerAvatar player={players.get(row.playerId)} /><strong>{row.playerName}</strong></span> },
          { id: 'buyer', label: 'Clube interessado', sortValue: (row) => clubs.get(row.buyerId)?.name ?? '', render: (row) => {
            const club = clubs.get(row.buyerId);
            return club ? <span className={styles.tableClub}><ClubBadge name={club.name} image={club.identity?.facts.image} />{club.name}</span> : row.buyerId;
          } },
          { id: 'amount', label: 'Proposta', align: 'right', sortValue: (row) => row.amount, render: (row) => <strong className={styles.accent}>{currency(row.amount)}</strong> },
          { id: 'type', label: 'Tipo', render: () => 'Compra definitiva' },
          { id: 'expires', label: 'Validade', sortValue: (row) => row.season * 100 + row.expiresRound, render: (row) => `T${row.season} · ${period} ${row.expiresRound}` },
          { id: 'status', label: 'Status', render: (row) => <span className={row.status === 'pending' ? styles.accent : styles.muted}>{offerStatus[row.status]}</span> },
          { id: 'action', label: '', render: (row) => <button type="button" className={styles.secondaryButton} aria-label={`Analisar proposta por ${row.playerName}`}
            aria-haspopup="dialog" onClick={() => setSelected(row.id)}><Icon name="eye" size={15} />Analisar</button> },
        ]} /> : <p className={market.empty}>{status === 'pending' ? 'Nenhum clube enviou propostas pendentes nesta janela.' : 'Nenhuma proposta registrada com esse status.'}</p>}
    </Panel>
    {offer && <OfferDetails key={offer.id} offer={offer} player={players.get(offer.playerId)} buyer={clubs.get(offer.buyerId)}
      period={period} canRespond={canRespond} onClose={() => setSelected(undefined)} />}
  </>;
}

function OfferDetails({ offer, player, buyer, period, canRespond, onClose }: {
  offer: TransferOffer; player?: Player; buyer?: Team; period: string; canRespond?: boolean; onClose: () => void;
}) {
  const { respondOffer, counter } = useGameStore();
  const [counterOpen, setCounterOpen] = useState(false);
  const [amount, setAmount] = useState(offer.amount + Math.max(1000, Math.round(offer.amount * .1 / 1000) * 1000));
  const [error, setError] = useState<string | null>(null);
  function respond(accept: boolean) {
    respondOffer(offer.id, accept);
    const failure = useGameStore.getState().error;
    if (failure) setError(failure);
    else onClose();
  }
  return <MarketDrawer title={offer.playerName} subtitle={player && `${positionLabels[player.primaryPosition]} · ${player.age} anos`}
    icon={<PlayerAvatar player={player} />} closeLabel="Fechar proposta" onClose={onClose}>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <section>
      <h3><Icon name="mail" size={18} />Detalhes da proposta</h3>
      {buyer && <div className={views.marketIdentity}><ClubBadge name={buyer.name} image={buyer.identity?.facts.image} /><span><strong>{buyer.name}</strong><small>Clube interessado</small></span></div>}
      <dl className={views.marketFacts}>
        <div><dt>Valor da proposta</dt><dd>{currency(offer.amount)}</dd></div>
        <div><dt>Recebida</dt><dd>Temporada {offer.season} · {period} {offer.round}</dd></div>
        <div><dt>Validade</dt><dd>{period} {offer.expiresRound}</dd></div>
        <div><dt>Tipo</dt><dd>Compra definitiva</dd></div>
        <div><dt>Status</dt><dd>{offerStatus[offer.status]}</dd></div>
      </dl>
    </section>
    {player && <section>
      <h3><Icon name="trend" size={18} />Informações do jogador</h3>
      <dl className={views.marketFacts}>
        <div><dt>Força</dt><dd>{player.overall}</dd></div>
        <div><dt>Condição física</dt><dd><Level value={player.fitness} /></dd></div>
        <div><dt>Contrato</dt><dd>{player.contract ? `${player.contract.yearsRemaining} ano(s) restante(s)` : 'Sem contrato'}</dd></div>
        {player.contract && <div><dt>Salário</dt><dd>{currency(player.contract.salary)}/mês</dd></div>}
      </dl>
    </section>}
    {offer.status === 'pending' && <section>
      <div className={views.marketActions}>
        <button type="button" className={styles.primaryButton} aria-label={`Aceitar proposta por ${offer.playerName}`} disabled={!canRespond} onClick={() => respond(true)}>Aceitar proposta</button>
        <button type="button" className={styles.secondaryButton} disabled={!canRespond || offer.countered} aria-expanded={counterOpen}
          onClick={() => setCounterOpen(!counterOpen)}>Contraproposta</button>
        <button type="button" className={styles.secondaryButton} disabled={!canRespond} onClick={() => respond(false)}>Recusar</button>
      </div>
      {!canRespond && <p className={styles.muted}>O prazo, a janela ou o vínculo do jogador impede responder agora.</p>}
      {offer.countered && <small role="status" className={styles.muted}>Resposta final do comprador</small>}
      {counterOpen && !offer.countered && <form className={views.marketActions} onSubmit={(event) => {
        event.preventDefault();
        counter(offer.id, amount);
        const failure = useGameStore.getState().error;
        setError(failure);
        if (!failure) setCounterOpen(false);
      }}>
        <label className={styles.filterLabel}>Contraproposta por {offer.playerName} (R$)<input type="number" min={offer.amount + 1} max={1e12} value={amount}
          onChange={(event) => setAmount(Number(event.target.value))} required /></label>
        <button className={styles.secondaryButton} disabled={!canRespond}>Negociar valor</button>
      </form>}
    </section>}
  </MarketDrawer>;
}

interface Movement {
  id: string; name: string; club: string; type: string; amount: number; status: string; season: number; round: number;
  from: string; to: string; playerId: string; toId: string; returned?: boolean;
}

export function MarketNegotiations({ career, team, clubs, draft, onDraft, onDiscard }: {
  career: Career; team: Team; clubs: Map<string, Team>; draft?: MarketDraft & { player: Player }; onDraft: () => void; onDiscard: () => void;
}) {
  const navigate = useGameStore((state) => state.navigate);
  const period = career.settings ? 'Semana' : 'Rodada';
  const [selected, setSelected] = useState<Movement>();
  const transfers = career.systems.transfers.filter((entry) => entry.fromId === team.id || entry.toId === team.id).map((entry) => ({
    id: entry.id, name: entry.playerName, club: entry.toId === team.id ? entry.fromName : entry.toName, type: entry.toId === team.id ? 'Entrada' : 'Saída',
    from: entry.fromName, to: entry.toName, playerId: entry.playerId, toId: entry.toId,
    amount: entry.fee, status: 'Concluída', season: entry.season, round: entry.round,
  }));
  const loans = career.systems.loans.filter((entry) => entry.fromId === team.id || entry.toId === team.id).map((entry) => {
    const from = clubs.get(entry.fromId)?.name ?? entry.fromId;
    const to = clubs.get(entry.toId)?.name ?? entry.toId;
    return { id: entry.id, name: entry.playerName, club: entry.toId === team.id ? from : to, from, to, playerId: entry.playerId, toId: entry.toId, type: 'Empréstimo',
      status: entry.status === 'active' ? 'Em andamento' : 'Encerrado', amount: entry.fee, season: entry.season, round: entry.round, returned: entry.status === 'returned' };
  });
  const active = loans.filter((entry) => !entry.returned);
  const history = [...transfers, ...loans.filter((entry) => entry.returned)].sort((a, b) => b.season - a.season || b.round - a.round);
  const accepted = selected?.type === 'Saída' ? career.systems.offers.find((offer) => offer.status === 'accepted'
    && offer.playerId === selected.playerId && offer.buyerId === selected.toId && offer.season === selected.season
    && offer.round <= selected.round && offer.expiresRound >= selected.round && offer.amount === selected.amount) : undefined;

  function table(caption: string, rows: Movement[]) {
    return <DataTable caption={caption} rows={rows} getRowId={(row) => row.id} pageSize={10} scrollClassName={market.transactionTable} columns={[
      { id: 'name', label: 'Jogador', sortValue: (row) => row.name, render: (row) => <button className={styles.textButton} aria-haspopup="dialog" onClick={() => setSelected(row)}>{row.name}</button> },
      { id: 'club', label: 'Clube', render: (row) => row.club },
      { id: 'type', label: 'Tipo', render: (row) => row.type },
      { id: 'amount', label: 'Valor', align: 'right', sortValue: (row) => row.amount, render: (row) => currency(row.amount) },
      { id: 'status', label: 'Status', render: (row) => row.status },
      { id: 'period', label: 'Atualização', sortValue: (row) => row.season * 100 + row.round, render: (row) => row.returned ? `Fim de T${row.season}` : `T${row.season} · ${period} ${row.round}` },
    ]} />;
  }

  return <div className={views.stack}>
    <Panel title="Minhas negociações" icon="market" className={views.surface}>
      {draft ? <div className={market.draft}>
        <div><strong>{draft.player.name}</strong><p className={styles.muted}>{clubs.get(draft.player.currentTeamId ?? '')?.name ?? 'Sem clube'} · {draft.kind === 'loan' ? 'Empréstimo' : 'Compra'} · Rascunho</p>
          <small className={styles.muted}>{currency(draft.offer)} · Temporada {draft.season} · {period} {draft.round}</small></div>
        <div className={views.marketActions}><button className={styles.primaryButton} onClick={onDraft}>Continuar negociação</button>
          <button className={styles.secondaryButton} onClick={onDiscard}>Descartar rascunho</button></div>
      </div> : <p className={market.empty}>Suas negociações em preparação aparecerão aqui.</p>}
    </Panel>
    {active.length > 0 && <Panel title="Empréstimos em andamento" icon="market" className={`${views.surface} ${views.dense}`}>{table('Empréstimos em andamento', active)}</Panel>}
    <Panel title="Histórico de negociações" icon="history" className={`${views.surface} ${views.dense}`}
      action={<button className={styles.textButton} onClick={() => navigate('history')}>Ver movimentações do mercado <Icon name="arrow" size={15} /></button>}>
      {history.length ? table('Histórico de negociações', history) : <p className={market.empty}>Nenhuma transferência ou empréstimo encerrado no histórico do clube.</p>}
    </Panel>
    {selected && <MarketDrawer title={selected.name} subtitle={`${selected.type} · ${selected.status}`} onClose={() => setSelected(undefined)}>
      <section><h3>Movimentações registradas</h3><ol className={market.needs}>
        {accepted && <li><div><strong>Proposta recebida</strong><small>Temporada {accepted.season} · {period} {accepted.round}</small></div></li>}
        {accepted?.countered && <li><div><strong>Resposta final do comprador</strong><small>{currency(accepted.amount)}</small></div></li>}
        <li><div><strong>{selected.from} → {selected.to}</strong><small>Temporada {selected.season} · {period} {selected.round} · {currency(selected.amount)}</small></div></li>
        {selected.returned && <li><div><strong>Retorno ao clube de origem</strong><small>Fim da temporada {selected.season}</small></div></li>}
      </ol></section>
    </MarketDrawer>}
  </div>;
}
