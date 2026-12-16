import { useDeferredValue, useId, useMemo, useState } from 'react';
import { tradeOpen, transferRound, type Career } from '../../engine/career/career';
import { clubAcademy } from '../../engine/career/academy';
import { spendingRoom } from '../../engine/career/market';
import { youthCandidates, youthEvaluation, youthMarketCapacity, youthRivals, youthScoutingFee } from '../../engine/career/youthMarket';
import { ownTeam } from '../../engine/career/world';
import { ClubBadge } from '../components/ClubBadge';
import { DataTable } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { Panel } from '../components/Panel';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useGameStore } from '../store/gameStore';
import { currency, positionLabels } from '../utils';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import market from './Market.module.css';
import { countries, countryOf } from '../../engine/career/leagueCatalog';
import { MarketDrawer } from './MarketDrawer';
import { marketSearchText } from './MarketSearch';

export function YouthMarket({ career, initialPlayer = '' }: { career: Career; initialPlayer?: string }) {
  const { currentRound, scoutYouthMarket, offerYouthMarket } = useGameStore();
  const [search, setSearch] = useState('');
  const query = marketSearchText(useDeferredValue(search));
  const [age, setAge] = useState('');
  const [position, setPosition] = useState('');
  const [clubId, setClubId] = useState('');
  const [country, setCountry] = useState('');
  const [ceiling, setCeiling] = useState(0);
  const [filters, setFilters] = useState(false);
  const filterId = useId();
  const [selected, setSelected] = useState(initialPlayer);
  const [draftOffer, setOffer] = useState<number>();
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const buyer = ownTeam(career);
  const all = useMemo(() => youthCandidates(career).map(({ team, prospect }) => ({ team, prospect, ...youthEvaluation(career, buyer.id, prospect),
    searchKey: marketSearchText(`${prospect.player.name} ${team.name}`) })), [career, buyer.id]);
  const rows = useMemo(() => all.filter(({ team, prospect: { player }, price, searchKey }) => (!age || player.age === Number(age)) && (!position || player.primaryPosition === position)
    && (!country || team.countryId === country) && (!clubId || team.id === clubId) && (!ceiling || price <= ceiling) && searchKey.includes(query)),
  [all, age, position, country, clubId, ceiling, query]);
  const clubs = new Map(all.filter(({ team }) => !country || team.countryId === country).map((row) => [row.team.id, row.team]));
  const player = all.find((row) => row.prospect.player.id === selected);
  const offer = draftOffer ?? player?.price ?? 0;
  const rivals = player ? youthRivals(career, player.team, player.prospect, transferRound(career, currentRound)) : [];
  const room = spendingRoom(buyer);
  const active = career.systems.board.status === 'active';
  const blocked = !active ? 'Assuma um clube para negociar direitos.' : !tradeOpen(career, currentRound) ? 'Negociações disponíveis na janela de transferências.'
    : clubAcademy(career, buyer).prospects.length >= youthMarketCapacity ? 'As categorias de base atingiram o limite de atletas.' : offer > room ? 'A proposta precisa preservar a reserva da folha.' : null;
  function action(run: () => void) {
    run();
    const { error, message } = useGameStore.getState();
    setFeedback(error || message ? { error: !!error, text: error ?? message! } : undefined);
  }

  return <div className={views.stack}>
    <Panel title="Jovens Promessas" icon="academy" className={`${views.surface} ${views.dense}`}>
      <div className={market.searchPanel}>
        <div className={market.searchBar}>
          <label><Icon name="search" size={19} /><input type="search" aria-label="Buscar jovem ou clube" placeholder="Buscar jovem ou clube..." value={search}
            onChange={(event) => setSearch(event.target.value)} /></label>
          <button className={styles.secondaryButton} aria-controls={filterId} aria-expanded={filters} onClick={() => setFilters(!filters)}>Filtros</button>
        </div>
        <div className={market.filters} id={filterId} hidden={!filters}>
          {career.settings && <label className={styles.filterLabel}>País do clube<select value={country} onChange={(e) => { setCountry(e.target.value); setClubId(''); }}><option value="">Todos</option>{Object.entries(countries).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}</select></label>}
          <label className={styles.filterLabel}>Idade<select value={age} onChange={(e) => setAge(e.target.value)}><option value="">Todas</option>{[16, 17, 18, 19].map((value) => <option key={value}>{value}</option>)}</select></label>
          <label className={styles.filterLabel}>Posição<select value={position} onChange={(e) => setPosition(e.target.value)}><option value="">Todas</option>{Object.entries(positionLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label className={styles.filterLabel}>Clube<select value={clubId} onChange={(e) => setClubId(e.target.value)}><option value="">Todos</option>{[...clubs.values()].sort((a, b) => a.name.localeCompare(b.name)).map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
          <label className={styles.filterLabel}>Valor estimado máximo (R$)<input type="number" inputMode="numeric" min={0} placeholder="Sem limite" value={ceiling || ''} onChange={(e) => setCeiling(Number(e.target.value))} /></label>
        </div>
      </div>
      {rows.length ? <DataTable key={`${age}:${position}:${country}:${clubId}:${ceiling}:${query}`} caption="Jovens de outros clubes" rows={rows} pageSize={12}
        getRowId={(row) => row.prospect.player.id} scrollClassName={market.transactionTable} columns={[
          { id: 'name', label: 'Jogador', sortValue: (row) => row.prospect.player.name, render: (row) => <button className={styles.textButton} aria-haspopup="dialog"
            onClick={() => { setSelected(row.prospect.player.id); setOffer(row.price); setFeedback(undefined); }}>{row.prospect.player.name}</button> },
          { id: 'club', label: 'Clube', sortValue: ({ team }) => team.name, render: ({ team }) => <span className={styles.tableClub}><ClubBadge name={team.name} image={team.identity?.facts.image} />{team.name}</span> },
          { id: 'age', label: 'Idade', sortValue: ({ prospect }) => prospect.player.age, render: ({ prospect }) => prospect.player.age },
          { id: 'position', label: 'Pos.', render: ({ prospect }) => positionLabels[prospect.player.primaryPosition] },
          { id: 'strength', label: 'Força', sortValue: ({ prospect }) => prospect.player.overall, render: ({ prospect }) => prospect.player.overall },
          { id: 'potential', label: 'Potencial estimado', render: (row) => `${row.low}–${row.high} · ${row.confidence}%` },
          { id: 'fee', label: 'Valor estimado', align: 'right', sortValue: (row) => row.price, render: (row) => currency(row.price) },
        ]} /> : <p className={market.empty}>Nenhum jovem encontrado com esses filtros.</p>}
    </Panel>
    {player && <MarketDrawer title={player.prospect.player.name} subtitle={`${player.team.name} · ${countryOf(player.team.countryId).name} · ${player.prospect.player.age} anos`}
      icon={<PlayerAvatar player={player.prospect.player} />} onClose={() => setSelected('')}>
      <section>
        <h3><Icon name="academy" size={18} />Observação</h3>
        <dl className={views.marketFacts}>
          <div><dt>Posição</dt><dd>{positionLabels[player.prospect.player.primaryPosition]}</dd></div>
          <div><dt>Força atual</dt><dd>{player.prospect.player.overall}</dd></div>
          <div><dt>Potencial estimado</dt><dd>{player.low}–{player.high} · {player.confidence}% de confiança</dd></div>
          <div><dt>Valor estimado</dt><dd>{currency(player.price)}</dd></div>
        </dl>
        <p className={styles.muted}>{rivals.length ? `Interesse de ${rivals.map((club) => club.name).join(' e ')}.` : 'Sem concorrência identificada.'}</p>
        <button className={styles.secondaryButton} disabled={!active || player.level >= 3 || buyer.budget < youthScoutingFee(player.level)} onClick={() => action(() => scoutYouthMarket(selected))}>
          {player.level >= 3 ? 'Avaliação completa' : `Solicitar observação · ${currency(youthScoutingFee(player.level))}`}
        </button>
      </section>
      <section>
        <h3><Icon name="market" size={18} />Direitos do jogador</h3>
        <form className={views.marketActions} onSubmit={(event) => { event.preventDefault(); if (!blocked) action(() => offerYouthMarket(selected, offer)); }}>
          <label className={styles.filterLabel}>Proposta pelos direitos (R$)<input type="number" value={offer} min={1000} required onChange={(event) => setOffer(Number(event.target.value))} /></label>
          <button className={styles.primaryButton} disabled={!!blocked}>Enviar proposta para a base</button>
        </form>
        <p className={styles.muted}>Verba preservando a folha · {currency(room)}. {blocked ?? 'O atleta contratado entra nas categorias de base.'}</p>
        {feedback && <p role="status" className={feedback.error ? styles.error : styles.notice}>{feedback.text}</p>}
      </section>
    </MarketDrawer>}
  </div>;
}
