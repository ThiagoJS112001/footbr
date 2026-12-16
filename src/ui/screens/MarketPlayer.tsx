import { useId, useMemo, useState } from 'react';
import { askingPrice, sellingPrice, tradeOpen, transferRound, type Career } from '../../engine/career/career';
import { careerConfig } from '../../engine/career/config';
import { activeLoan, canSell, loanAvailability, loanFee, rosterSize, signingInterest, spendingRoom } from '../../engine/career/market';
import { countryOf, leagueDefinition } from '../../engine/career/leagueCatalog';
import { worldLeagues } from '../../engine/career/world';
import { getPlayerSeasonStats } from '../../engine/league';
import type { Player, Team } from '../../engine/models';
import { DataTable } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { Level } from '../components/ClubMetrics';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerHonors } from '../components/PlayerHonors';
import { PlayerTraitBadge } from '../components/PlayerTraitBadge';
import { useGameStore } from '../store/gameStore';
import { useUiStore, type MarketDraft } from '../store/uiStore';
import { currency, positionLabels } from '../utils';
import { MarketDrawer } from './MarketDrawer';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import market from './Market.module.css';

export function marketWindow(career: Career, team: Team, round: number) {
  const open = tradeOpen(career, round, team);
  const months = leagueDefinition(team.leagueId)?.transferMonths;
  const period = months?.map((month) => new Date(Date.UTC(2026, month - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })).join(', ');
  return { open, period: career.settings ? period ?? 'Calendário do campeonato' : 'Rodadas 1–4 e 20–23' };
}

export function MarketPlayer({ career, team, player, club, players, round, onClose, onComplete }: {
  career: Career; team: Team; player: Player; club?: Team; players: ReadonlyMap<string, Player>; round: number; onClose: () => void; onComplete: () => void;
}) {
  const { navigate, buy, sell, borrow, watchPlayer } = useGameStore();
  const draft = useUiStore((state) => state.marketDraft);
  const current = draft?.teamId === team.id && draft.season === career.season && draft.playerId === player.id ? draft : null;
  const [editing, setEditing] = useState(current?.kind);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const reasonId = useId();
  const loan = activeLoan(career, player.id);
  const own = club?.id === team.id;
  const watch = career.systems.watchlist.some((entry) => entry.playerId === player.id);
  const otherWatch = watch ? career.systems.watchlist.find((entry) => entry.playerId !== player.id && players.has(entry.playerId)) : undefined;
  const interest = signingInterest(player, team, club);
  const ask = club ? askingPrice(player) : 0;
  const window = marketWindow(career, team, round);
  const globalBlock = career.systems.board.status !== 'active' ? 'Assuma um clube para negociar.' : !window.open ? `Transferência indisponível fora da janela. Período do clube · ${window.period}.` : null;
  const acquireBlock = globalBlock ?? (loan ? 'O jogador está emprestado até o fim da temporada.'
    : rosterSize(career, team.id) >= 35 ? 'Seu elenco atingiu o limite de 35 jogadores, incluindo retornos de empréstimo.' : null);
  const buyBlock = acquireBlock ?? (club && !canSell(club, player) ? 'O clube precisa manter cobertura para a posição.'
    : team.budget < 0 || ask > team.budget ? 'O preço pedido supera o saldo disponível.'
      : career.settings && ask + interest.salary * careerConfig.salaryReserveMonths > spendingRoom(team) ? 'O preço e o salário excedem a verba que preserva a reserva salarial.' : null);
  const loanCost = loanFee(player) + (player.contract?.salary ?? 0) * 2;
  const loanBlock = acquireBlock ?? loanAvailability(career, player, club)
    ?? (team.budget < loanCost ? 'O saldo precisa cobrir a taxa de empréstimo e dois salários.' : null);
  const saleBlock = globalBlock ?? (loan ? 'O atleta pertence ao clube que o emprestou.' : own && !canSell(team, player) ? 'O elenco precisa manter cobertura para essa formação.' : null);
  const stats = useMemo(() => getPlayerSeasonStats(worldLeagues(career), player.id), [career, player.id]);
  const records = historyOpen ? career.systems.playerHistory.filter((entry) => entry.playerId === player.id).slice().reverse() : [];
  const update = useUiStore.setState;

  function start(kind: MarketDraft['kind']) {
    if (current?.kind !== kind) update({ marketDraft: { playerId: player.id, teamId: team.id, kind,
      offer: kind === 'loan' ? loanFee(player) : ask, salary: kind === 'loan' ? player.contract!.salary : interest.salary,
      years: 3, season: career.season, round: transferRound(career, round) } });
    setError(null);
    setEditing(kind);
  }

  function revise(terms: Partial<Pick<MarketDraft, 'offer' | 'salary' | 'years'>>) {
    if (current) update({ marketDraft: { ...current, ...terms, round: transferRound(career, round) } });
  }

  function complete(action: () => void) {
    action();
    const failure = useGameStore.getState().error;
    if (failure) { setError(failure); return; }
    if (current) update({ marketDraft: null });
    onComplete();
  }

  const fee = editing === 'loan' ? loanFee(player) : current?.offer ?? ask;
  const wage = editing === 'loan' ? player.contract?.salary ?? 0 : current?.salary ?? interest.salary;
  const seasonWeeks = career.league.schedule.length;
  const contractWeeks = seasonWeeks - round + 1 + (editing === 'buy' ? ((current?.years ?? 1) - 1) * seasonWeeks : 0);
  const inputBlock = editing === 'loan' ? loanBlock : buyBlock ?? (fee > team.budget ? 'A proposta supera o saldo disponível.'
    : career.settings && fee + wage * careerConfig.salaryReserveMonths > spendingRoom(team) ? 'A proposta precisa preservar a reserva da folha.' : null);
  return <MarketDrawer title={player.name} subtitle={`${club?.name ?? 'Sem clube'} · ${player.nationality} · ${player.age} anos`} icon={<PlayerAvatar player={player} />}
    closeLabel="Fechar jogador" onClose={onClose}>
    <section>
      <h3><Icon name="squad" size={18} />Perfil do jogador</h3>
      <dl className={views.marketFacts}>
        <div><dt>Posição principal</dt><dd>{positionLabels[player.primaryPosition]}</dd></div>
        <div><dt>Posição secundária</dt><dd>{player.secondaryPosition ? positionLabels[player.secondaryPosition] : '—'}</dd></div>
        <div><dt>Força geral</dt><dd><span className={styles.rating}>{player.overall}</span></dd></div>
        {player.potential !== undefined && <div><dt>Potencial</dt><dd>{player.potential}</dd></div>}
        <div><dt>Condição física</dt><dd><Level value={player.fitness} /></dd></div>
        <div><dt>Moral</dt><dd><Level value={player.morale} /></dd></div>
      </dl>
      {player.injury && <p className={styles.muted}>{player.injury.description} · {player.injury.remainingDays} dias restantes</p>}
      {player.discipline.suspendedMatches > 0 && <p className={styles.muted}>Suspensão · {player.discipline.suspendedMatches} jogo(s)</p>}
      <PlayerTraitBadge player={player} detailed />
      {stats.appearances > 0 && <p className={styles.muted}>Liga na temporada · {stats.appearances} jogos · {stats.minutes} min · {stats.goals} gols</p>}
    </section>
    <section>
      <h3><Icon name="finances" size={18} />Contrato e mercado</h3>
      <dl className={views.marketFacts}>
        {club?.countryId && <div><dt>País e liga do clube</dt><dd>{countryOf(club.countryId).name} · {leagueDefinition(club.leagueId)?.name}</dd></div>}
        <div><dt>Valor de mercado</dt><dd>{currency(player.marketValue)}</dd></div>
        {!own && <div><dt>Preço pedido</dt><dd className={ask > team.budget ? styles.loss : undefined}>{currency(ask)}</dd></div>}
        <div><dt>Salário atual</dt><dd>{player.contract ? `${currency(player.contract.salary)}/mês` : 'Sem contrato'}</dd></div>
        {player.contract && <div><dt>Vigência</dt><dd>{player.contract.yearsRemaining} ano(s) restante(s)</dd></div>}
        <div><dt>Janela do seu clube</dt><dd>{window.open ? 'Aberta' : 'Fechada'} · {window.period}</dd></div>
      </dl>
    </section>
    <section aria-label="Negociação">
      <h3><Icon name="market" size={18} />Negociação</h3>
      {own ? <>
        <p className={styles.muted}>Oferta de venda · {currency(sellingPrice(player))}</p>
        {saleBlock && <p className={styles.muted}>{saleBlock}</p>}
        <button className={styles.primaryButton} disabled={!!saleBlock} onClick={() => complete(() => sell(player.id))}>Aceitar oferta de venda</button>
      </> : <>
        <div className={views.marketActions}>
          <button className={styles.primaryButton} disabled={!!buyBlock} aria-describedby={buyBlock ? `${reasonId}-buy` : undefined} onClick={() => start('buy')}>Comprar jogador</button>
          <button className={styles.secondaryButton} disabled={!!loanBlock} aria-describedby={loanBlock ? `${reasonId}-${loanBlock === buyBlock ? 'buy' : 'loan'}` : undefined} onClick={() => start('loan')}>Solicitar empréstimo</button>
        </div>
        {buyBlock && <p id={`${reasonId}-buy`} className={styles.muted}>Compra · {buyBlock}</p>}
        {loanBlock && loanBlock !== buyBlock && <p id={`${reasonId}-loan`} className={styles.muted}>Empréstimo · {loanBlock}</p>}
        {editing && current && <form className={market.deal} onSubmit={(event) => {
          event.preventDefault();
          if (inputBlock) return;
          complete(() => editing === 'loan' ? borrow(player.id) : buy(player.id, current.offer, current.salary, current.years));
        }}>
          {editing === 'buy' ? <div className={market.dealFields}>
            <label className={styles.filterLabel}>Proposta ao clube (R$)<input type="number" min={0} max={1e12} value={current.offer} required
              onChange={(event) => revise({ offer: Number(event.target.value) })} /></label>
            <label className={styles.filterLabel}>Salário mensal (R$)<input type="number" min={100} max={1e10} value={current.salary} required
              onChange={(event) => revise({ salary: Number(event.target.value) })} /></label>
            <label className={styles.filterLabel}>Anos de contrato<select value={current.years}
              onChange={(event) => revise({ years: Number(event.target.value) })}>{[1, 2, 3, 4, 5].map((year) => <option key={year}>{year}</option>)}</select></label>
          </div> : <p className={styles.muted}>Empréstimo até o fim da temporada com salário integral.</p>}
          <dl className={views.marketFacts} aria-label="Custo da contratação">
            <div><dt>{editing === 'loan' ? 'Taxa de empréstimo' : 'Transferência'}</dt><dd>{currency(fee)}</dd></div>
            <div><dt>Salário mensal</dt><dd>{currency(wage)}</dd></div>
            <div><dt>Saldo após a taxa</dt><dd>{currency(team.budget - fee)}</dd></div>
            {editing === 'buy' && <div><dt>Salário pedido</dt><dd>{currency(interest.salary)}/mês</dd></div>}
            <div><dt>{editing === 'loan' ? 'Custo estimado até o retorno' : 'Custo estimado do contrato'}</dt><dd>{currency(fee + wage * contractWeeks / 4)}</dd></div>
          </dl>
          {inputBlock && <p className={styles.muted}>{inputBlock}</p>}
          {editing === 'buy' && <p className={styles.muted}>{interest.description}</p>}
          <button className={styles.primaryButton} disabled={!!inputBlock}>{editing === 'loan' ? 'Confirmar empréstimo' : 'Enviar proposta'}</button>
        </form>}
      </>}
      {error && <p className={styles.error} role="status">{error}</p>}
    </section>
    <section>
      <div className={views.marketActions}>
        {(!own || watch) && <button className={styles.secondaryButton} aria-pressed={watch} onClick={() => {
          watchPlayer(player.id);
          setError(useGameStore.getState().error);
        }}>{watch ? 'Deixar de observar' : 'Observar jogador'}</button>}
        <button className={styles.secondaryButton} onClick={() => {
          update({ compareRight: player.id, compareLeft: (team.squad.find((entry) => entry.id !== player.id && entry.primaryPosition === player.primaryPosition)
            ?? team.squad.find((entry) => entry.id !== player.id))?.id ?? '' });
          navigate('compare');
        }}>Comparar com meu elenco</button>
        {otherWatch && <button className={styles.secondaryButton} onClick={() => {
          update({ compareLeft: otherWatch.playerId, compareRight: player.id });
          navigate('compare');
        }}>Comparar observados</button>}
        <button className={styles.secondaryButton} aria-expanded={historyOpen} onClick={() => setHistoryOpen(!historyOpen)}>Consultar histórico</button>
      </div>
      {historyOpen && <>
        {records.length > 0 && <DataTable caption="Histórico do jogador" rows={records} pageSize={5} getRowId={(row) => `${row.season}:${row.teamId}`} columns={[
          { id: 'season', label: 'Temp.', render: (row) => row.season }, { id: 'club', label: 'Clube', render: (row) => row.teamName },
          { id: 'stats', label: 'Jogos / gols', render: (row) => `${row.appearances} / ${row.goals}` }, { id: 'titles', label: 'Títulos', render: (row) => row.titles.join(', ') || '—' },
        ]} />}
        <PlayerHonors career={career} playerId={player.id} player={player} />
      </>}
    </section>
  </MarketDrawer>;
}
