import { useDeferredValue, useId, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { askingPrice, sellingPrice, transferRound, type Career } from '../../engine/career/career';
import { clubAcademy } from '../../engine/career/academy';
import { countries } from '../../engine/career/leagueCatalog';
import { canSell, loanAvailability, spendingRoom } from '../../engine/career/market';
import { marketRadar } from '../../engine/career/marketRadar';
import { allWorldLeagues } from '../../engine/career/world';
import { youthAskingPrice, youthCandidates, youthEvaluation, youthMarketCapacity } from '../../engine/career/youthMarket';
import type { Player, PlayerPosition, Team } from '../../engine/models';
import { ClubBadge } from '../components/ClubBadge';
import { DataTable, type Column } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { Panel } from '../components/Panel';
import { useGameStore } from '../store/gameStore';
import { initialMarketFilters, useUiStore } from '../store/uiStore';
import { currency, positionLabels } from '../utils';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import market from './Market.module.css';

const ageRanges = [
  { label: 'Até 17', min: 0, max: 17 }, { label: '18–25', min: 18, max: 25 },
  { label: '26–30', min: 26, max: 30 }, { label: '31–34', min: 31, max: 34 }, { label: '35+', min: 35, max: Infinity },
];

export const marketSearchText = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
const marketFilters = (state: ReturnType<typeof useUiStore.getState>) => ({
  marketPosition: state.marketPosition, marketSearch: state.marketSearch, marketSource: state.marketSource,
  marketAge: state.marketAge, marketClub: state.marketClub, marketCountry: state.marketCountry, marketLeague: state.marketLeague,
  marketStrength: state.marketStrength, marketMaxStrength: state.marketMaxStrength, marketMinValue: state.marketMinValue, marketMaxValue: state.marketMaxValue,
  marketContract: state.marketContract, marketAvailable: state.marketAvailable, marketProspects: state.marketProspects,
});

interface MarketRow { player: Player; club?: Team; searchKey: string }

export function MarketSearch({ career, team, clubs, players, open, round, onPlayer, onYouth }: {
  career: Career; team: Team; clubs: Team[]; players: Map<string, Player>; open: boolean; round: number;
  onPlayer: (player: Player) => void; onYouth: (id: string) => void;
}) {
  const { marketPosition: position, marketSearch: search, marketSource: source, marketAge: age, marketClub: clubId,
    marketCountry: country, marketLeague: leagueId, marketStrength: strength, marketMaxStrength: maxStrength,
    marketMinValue: minValue, marketMaxValue: maxValue, marketContract: contract, marketAvailable: available, marketProspects: prospects } = useUiStore(useShallow(marketFilters));
  const update = useUiStore.setState;
  const navigate = useGameStore((state) => state.navigate);
  const watchPlayer = useGameStore((state) => state.watchPlayer);
  const [filtersOpen, setFiltersOpen] = useState(() => {
    const filters = marketFilters(useUiStore.getState());
    return Object.keys(filters).some((key) => key !== 'marketSearch' && filters[key as keyof typeof filters] !== initialMarketFilters[key as keyof typeof filters]);
  });
  const filterId = useId();
  const query = marketSearchText(useDeferredValue(search));
  const leagues = useMemo(() => allWorldLeagues(career), [career]);
  const clubLeague = useMemo(() => new Map(leagues.flatMap((league) => league.teams.map((club) => [club.id, league] as const))), [leagues]);
  const byClub = useMemo(() => new Map(clubs.map((club) => [club.id, club])), [clubs]);
  const catalog = useMemo<MarketRow[]>(() => [...players.values()].map((player) => {
    const club = player.currentTeamId ? byClub.get(player.currentTeamId) : undefined;
    return { player, club, searchKey: marketSearchText(`${player.name} ${club?.name ?? ''}`) };
  }), [players, byClub]);
  const watched = useMemo(() => new Set(career.systems.watchlist.map((entry) => entry.playerId)), [career.systems.watchlist]);
  const onLoan = useMemo(() => new Set(career.systems.loans.filter((entry) => entry.status === 'active').map((entry) => entry.playerId)), [career.systems.loans]);
  const radar = useMemo(() => marketRadar(career), [career]);
  const recommended = useMemo(() => new Map(radar.recommendations.map(({ player }, index) => [player.id, index])), [radar]);
  const hasFilters = source !== 'market' || position !== 'all' || age !== 'all' || clubId !== 'all' || country !== 'all'
    || leagueId !== 'all' || strength > 0 || maxStrength > 0 || minValue > 0 || maxValue > 0 || contract !== 'all' || available || prospects;
  const showResults = hasFilters || !!query || !!search.trim();

  const rows = useMemo(() => {
    if (!showResults) return [];
    const ageRange = ageRanges.find((range) => range.label === age);
    const results = catalog.filter(({ player, club, searchKey }) => {
      if ((source === 'clubs' || source === 'market' && !query) && (!club || club.id === team.id)) return false;
      if (source === 'own' && club?.id !== team.id || source === 'free' && club || source === 'watch' && !watched.has(player.id)
        || source === 'loans' && (!club || loanAvailability(career, player, club)) || source === 'recommended' && !recommended.has(player.id)) return false;
      if (position !== 'all' && player.primaryPosition !== position || ageRange && (player.age < ageRange.min || player.age > ageRange.max)
        || clubId !== 'all' && club?.id !== clubId || country !== 'all' && (!club || (club.countryId ?? 'BR') !== country)
        || leagueId !== 'all' && (!club || clubLeague.get(club.id)?.id !== leagueId)) return false;
      if (player.overall < strength || maxStrength && player.overall > maxStrength || player.marketValue < minValue || maxValue && player.marketValue > maxValue
        || prospects && (player.age > 21 || (player.potential ?? player.overall) < player.overall + 8)) return false;
      if (contract === 'free' && player.contract || contract === 'expiring' && player.contract?.yearsRemaining !== 1
        || contract === 'long' && (!player.contract || player.contract.yearsRemaining <= 1) || contract === 'loan' && !onLoan.has(player.id)) return false;
      return (!available || !club || !onLoan.has(player.id) && canSell(club, player)) && searchKey.includes(query);
    });
    return source === 'recommended' ? results.sort((a, b) => recommended.get(a.player.id)! - recommended.get(b.player.id)!) : results;
  }, [showResults, catalog, source, team.id, watched, career, recommended, age, position, clubId, country, leagueId, clubLeague, strength, maxStrength, minValue, maxValue, prospects, contract, onLoan, available, query]);

  const clubOptions = useMemo(() => clubs.filter((club) => (source !== 'own' || club.id === team.id)
    && (country === 'all' || (club.countryId ?? 'BR') === country) && (leagueId === 'all' || clubLeague.get(club.id)?.id === leagueId))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [clubs, source, team.id, country, leagueId, clubLeague]);
  const watchAlerts = career.systems.watchlist.flatMap((entry) => {
    const player = players.get(entry.playerId);
    if (!player) return [{ id: entry.playerId, text: `${entry.playerName} saiu do catálogo da carreira.` }];
    const changes = [player.marketValue !== entry.value ? `valor ${currency(entry.value)} → ${currency(player.marketValue)}` : '',
      player.currentTeamId !== entry.clubId ? byClub.get(player.currentTeamId ?? '')?.name ?? 'sem clube' : ''].filter(Boolean);
    return changes.length ? [{ id: player.id, text: `${player.name} · ${changes.join(' · ')}` }] : [];
  });
  const youth = useMemo(() => {
    if (showResults || career.systems.board.status !== 'active' || clubAcademy(career, team).prospects.length >= youthMarketCapacity) return undefined;
    const room = spendingRoom(team);
    return youthCandidates(career).map(({ prospect, team: owner }) => ({ prospect, owner, ...youthEvaluation(career, team.id, prospect) }))
      .filter((entry) => entry.price <= room)
      .sort((a, b) => b.low - a.low || a.price - b.price)
      .find(({ owner, prospect, price }) => clubAcademy(career, owner).prospects.filter((entry) => entry.status === 'available').length > 2
        && youthAskingPrice(career, owner, prospect, transferRound(career, round), price) <= room);
  }, [career, team, showResults, round]);
  const columns = useMemo<Column<MarketRow>[]>(() => [
    { id: 'name', label: 'Jogador', sortValue: ({ player }) => player.name, render: ({ player }) => <button className={styles.textButton} aria-haspopup="dialog" onClick={() => onPlayer(player)}>{player.name}</button> },
    { id: 'position', label: 'Pos.', sortValue: ({ player }) => player.primaryPosition, render: ({ player }) => <span className={styles.positionTag}>{positionLabels[player.primaryPosition]}</span> },
    { id: 'age', label: 'Idade', sortValue: ({ player }) => player.age, render: ({ player }) => player.age },
    { id: 'strength', label: 'Força', sortValue: ({ player }) => player.overall, render: ({ player }) => <span className={styles.rating}>{player.overall}</span> },
    { id: 'club', label: 'Clube', sortValue: ({ club }) => club?.name ?? '', render: ({ club }) => club ? <span className={styles.tableClub}><ClubBadge name={club.name} image={club.identity?.facts.image} />{club.name}</span> : 'Sem clube' },
    { id: 'value', label: 'Valor de mercado', align: 'right', sortValue: ({ player }) => player.marketValue, render: ({ player }) => currency(player.marketValue) },
    { id: 'price', label: source === 'own' ? 'Oferta de venda' : 'Preço pedido', align: 'right', sortValue: ({ player }) => priceOf(player, team.id), render: ({ player }) => currency(priceOf(player, team.id)) },
    { id: 'contract', label: 'Contrato', sortValue: ({ player }) => player.contract?.yearsRemaining ?? 0, render: ({ player }) => player.contract ? `${player.contract.yearsRemaining} a.` : 'Livre' },
  ], [onPlayer, source, team.id]);

  function setSource(next: string) {
    update({ ...initialMarketFilters, marketSource: next });
  }

  return <div className={views.stack}>
    <section className={`${styles.panel} ${market.searchPanel}`} aria-label="Busca do mercado">
      <div className={market.searchBar}>
        <label><Icon name="search" size={19} /><input type="search" aria-label="Buscar jogador ou clube" placeholder="Buscar jogador ou clube..." value={search}
          onChange={(event) => update({ marketSearch: event.target.value })} /></label>
        <button className={styles.secondaryButton} aria-expanded={filtersOpen} aria-controls={filterId} onClick={() => setFiltersOpen(!filtersOpen)}><Icon name="chevron" size={16} />Filtros</button>
      </div>
      <div className={market.shortcuts}>
        <button className={styles.secondaryButton} aria-pressed={source === 'watch'} onClick={() => setSource(source === 'watch' ? 'market' : 'watch')}>Observados ({watched.size})</button>
        <button className={styles.secondaryButton} onClick={() => navigate('compare')}>Comparar jogadores</button>
        {showResults && <button className={styles.textButton} onClick={() => setSource('market')}>Limpar busca e filtros</button>}
      </div>
      <div className={market.filters} id={filterId} hidden={!filtersOpen}>
        <label className={styles.filterLabel}>Lista<select value={source} onChange={(event) => update({ marketSource: event.target.value, marketClub: 'all' })}>
          <option value="market">Mercado</option><option value="all">Todos os jogadores</option><option value="clubs">Jogadores de outros clubes</option>
          <option value="own">Meu elenco · vender</option><option value="free">Sem clube</option><option value="watch">Observados ({watched.size})</option>
          <option value="loans">Disponíveis por empréstimo</option><option value="recommended">Recomendados pelo Radar</option>
        </select></label>
        <label className={styles.filterLabel}>Posição<select value={position} onChange={(event) => update({ marketPosition: event.target.value as PlayerPosition | 'all' })}><option value="all">Todas</option>{Object.entries(positionLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label className={styles.filterLabel}>Faixa etária<select value={age} onChange={(event) => update({ marketAge: event.target.value })}><option value="all">Todas</option>{ageRanges.map(({ label }) => <option key={label}>{label}</option>)}</select></label>
        {career.settings && <label className={styles.filterLabel}>País do clube<select value={country} onChange={(event) => update({ marketCountry: event.target.value, marketLeague: 'all', marketClub: 'all' })}><option value="all">Todos</option>{Object.entries(countries).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}</select></label>}
        <label className={styles.filterLabel}>Campeonato<select value={leagueId} onChange={(event) => update({ marketLeague: event.target.value, marketClub: 'all' })}><option value="all">Todos</option>{leagues.filter((league) => country === 'all' || (league.teams[0]?.countryId ?? 'BR') === country).map((league) =>
          <option key={league.id} value={league.id}>{league.name}{career.settings && !career.settings.activeLeagueIds.includes(league.competitionId!) ? ' · Segundo plano' : ''}</option>)}</select></label>
        <label className={styles.filterLabel}>Clube<select value={clubId} onChange={(event) => update({ marketClub: event.target.value })}><option value="all">Todos</option>{clubOptions.map((club) => <option key={club.id} value={club.id}>{club.name}</option>)}</select></label>
        <label className={styles.filterLabel}>Força mínima<input type="number" min={0} max={99} value={strength || ''} onChange={(event) => update({ marketStrength: Math.max(0, Math.min(99, Number(event.target.value))) })} /></label>
        <label className={styles.filterLabel}>Força máxima<input type="number" min={0} max={99} value={maxStrength || ''} onChange={(event) => update({ marketMaxStrength: Math.max(0, Math.min(99, Number(event.target.value))) })} /></label>
        <label className={styles.filterLabel}>Valor mínimo (R$)<input type="number" min={0} step={1000} value={minValue || ''} onChange={(event) => update({ marketMinValue: Math.max(0, Number(event.target.value)) })} /></label>
        <label className={styles.filterLabel}>Valor máximo (R$)<input type="number" min={0} step={1000} value={maxValue || ''} onChange={(event) => update({ marketMaxValue: Math.max(0, Number(event.target.value)) })} /></label>
        <label className={styles.filterLabel}>Situação contratual<select value={contract} onChange={(event) => update({ marketContract: event.target.value })}>
          <option value="all">Todas</option><option value="free">Sem contrato</option><option value="expiring">Último ano</option><option value="long">Mais de um ano</option><option value="loan">Emprestado</option>
        </select></label>
        <div className={market.checks}><label><input type="checkbox" checked={available} onChange={(event) => update({ marketAvailable: event.target.checked })} />Disponíveis para negociar</label>
          <label><input type="checkbox" checked={prospects} onChange={(event) => update({ marketProspects: event.target.checked })} />Jovens promessas</label></div>
      </div>
    </section>
    {showResults ? <Panel title={source === 'recommended' ? 'Jogadores recomendados' : 'Resultados da busca'} icon="search" className={`${views.surface} ${views.dense}`}
      action={<small className={styles.muted} role="status">{rows.length} {rows.length === 1 ? 'jogador' : 'jogadores'}</small>}>
      {rows.length ? <DataTable key={JSON.stringify([source, position, age, clubId, query, country, leagueId, strength, maxStrength, minValue, maxValue, contract, available, prospects])}
        caption="Jogadores no mercado" pageSize={20} rows={rows} getRowId={({ player }) => player.id} scrollClassName={market.results}
        initialSort={source === 'recommended' ? undefined : { id: 'price', direction: 'asc' }}
        getRowProps={(row) => ({ onClick: (event) => { if (!(event.target instanceof Element && event.target.closest('button'))) onPlayer(row.player); } })}
        columns={columns} /> : <p className={market.empty}>Não encontramos jogadores com esses filtros. Experimente ampliar a busca.</p>}
    </Panel> : <div className={market.discovery}>
      <Panel title="Radar de Mercado" icon="target" className={views.surface}>
        {radar.needs.length ? <ul className={market.needs}>{radar.needs.slice(0, 3).map((need) => <li key={need.position}>
          <span className={styles.positionTag}>{positionLabels[need.position]}</span><div><strong>{need.reason}</strong>
            <small>{need.count} no elenco · {need.available} disponíveis{need.strength > 0 ? ` · Força média ${Math.round(need.strength)}` : ''}{need.expiring ? ` · ${need.expiring} no último ano` : ''}</small></div>
        </li>)}</ul> : <p className={market.empty}>O elenco tem cobertura nas posições avaliadas.</p>}
        <div className={market.radarAction}>
          <p>{radar.recommendations.length ? `${radar.recommendations.length} opções dentro da verba e da reserva salarial.` : 'Nenhum reforço dentro da verba e da reserva atuais.'}
            {!open && radar.recommendations.length > 0 && ' A janela está fechada.'}</p>
          {radar.recommendations.length > 0 && <button className={styles.primaryButton} onClick={() => setSource('recommended')}>Ver jogadores recomendados</button>}
        </div>
      </Panel>
      <Panel title="Oportunidades do Mercado" icon="market" className={views.surface}>
        <ul className={market.opportunities}>
          {[...radar.recommendations.slice(0, 2), ...radar.free.filter(({ player }) => !radar.recommendations.slice(0, 2).some((row) => row.player.id === player.id)).slice(0, 1)].map(({ player, fee, salary }) =>
            <li key={player.id}><button className={styles.textButton} aria-haspopup="dialog" onClick={() => onPlayer(player)}>{player.name}</button>
              <small>{positionLabels[player.primaryPosition]} · {player.overall} de força · {fee ? currency(fee) : 'Sem taxa'} · {currency(salary)}/mês</small></li>)}
          {youth && <li><button className={styles.textButton} aria-haspopup="dialog" onClick={() => onYouth(youth.prospect.player.id)}>{youth.prospect.player.name}</button><small>Jovem promessa · {youth.owner.name} · {currency(youth.price)} estimados</small></li>}
        </ul>
        {!radar.recommendations.length && !radar.free.length && !youth && <p className={market.empty}>Nenhuma oportunidade recomendada para a verba atual.</p>}
        <div className={market.radarAction}><button className={styles.secondaryButton} onClick={() => setSource('all')}>Ver todos os jogadores</button>
          <button className={styles.textButton} onClick={() => setSource('free')}>Agentes livres</button></div>
      </Panel>
    </div>}
    {watchAlerts.length > 0 && <Panel title="Novidades dos observados" icon="market" className={views.surface}>
      <ul className={styles.compactList}>{watchAlerts.map((alert) => <li key={alert.id}><span>{alert.text}</span>
        <button className={styles.textButton} onClick={() => watchPlayer(alert.id)}>Deixar de observar</button></li>)}</ul>
    </Panel>}
  </div>;
}

export function priceOf(player: Player, buyerId: string) {
  if (!player.currentTeamId) return 0;
  return player.currentTeamId === buyerId ? sellingPrice(player) : askingPrice(player);
}
