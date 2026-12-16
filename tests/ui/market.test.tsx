// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCareer } from '../../src/engine/career/career';
import { leagueCatalog } from '../../src/engine/career/leagueCatalog';
import { availableJobs } from '../../src/engine/career/board';
import { dismissCoach } from '../../src/engine/career/coach';
import { marketRadar } from '../../src/engine/career/marketRadar';
import { ownTeam, replaceTeams, worldTeams } from '../../src/engine/career/world';
import { App } from '../../src/ui/App';
import { careerOf, initialGameData, useGameStore } from '../../src/ui/store/gameStore';

beforeEach(() => { localStorage.clear(); useGameStore.setState(initialGameData); });
afterEach(cleanup);

if (!HTMLDialogElement.prototype.showModal) {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } },
  });
}

function start(international = false) {
  const store = useGameStore.getState();
  if (international) store.startNewGame(42, leagueCatalog.map(({ id }) => id));
  else store.startCustomGame(createCareer(42));
  store.selectTeam(useGameStore.getState().league!.teams[19].id);
  store.navigate('market');
  return careerOf(useGameStore.getState());
}

function startWithGap() {
  const career = start();
  const club = ownTeam(career);
  const squad = club.squad.filter((player) => player.primaryPosition !== 'LB');
  const draft = replaceTeams(career, [{ ...club, squad, budget: 25_000_000 }]);
  const free = draft.freeAgents[0];
  const funded = { ...draft, freeAgents: [{ ...free, primaryPosition: 'LB' as const, overall: 78, fitness: 100, injury: null }, ...draft.freeAgents.slice(1)] };
  useGameStore.setState(funded);
  return funded;
}

describe('novo Mercado', () => {
  it('apresenta recomendações reais e abre detalhes sem mudar de aba nem gravar uma transação', async () => {
    const career = startWithGap();
    const user = userEvent.setup();
    const recommended = marketRadar(career).recommendations[0];
    expect(recommended).toBeDefined();
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Radar de Mercado' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Oportunidades do Mercado' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Ver jogadores recomendados' }));
    const table = screen.getByRole('table', { name: 'Jogadores no mercado' });
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent(recommended.player.name);
    await user.click(within(table).getAllByRole('button', { name: recommended.player.name })[0]);
    const drawer = within(screen.getByRole('dialog', { name: recommended.player.name }));
    expect(drawer.getByText('Posição secundária')).toBeVisible();
    expect(drawer.getByText('Preço pedido')).toBeVisible();
    expect(useGameStore.getState().systems.transfers).toEqual(career.systems.transfers);
    await user.click(drawer.getByRole('button', { name: 'Observar jogador' }));
    await user.click(drawer.getByRole('button', { name: 'Deixar de observar' }));
    expect(useGameStore.getState().systems.watchlist).toEqual([]);
    await user.click(drawer.getByRole('button', { name: 'Fechar jogador' }));
    expect(screen.getByRole('button', { name: 'Buscar jogadores' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('pesquisa por clube e por jogador e pagina milhares de atletas do catálogo internacional', async () => {
    const career = start(true);
    const club = worldTeams(career).find((item) => item.countryId === 'ARG')!;
    expect(worldTeams(career).flatMap((item) => item.squad).length).toBeGreaterThan(5000);
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ver todos os jogadores' }));
    const table = screen.getByRole('table', { name: 'Jogadores no mercado' });
    expect(within(table).getAllByRole('row')).toHaveLength(21);
    await user.click(within(table).getByRole('button', { name: 'Força' }));
    expect(within(table).getByRole('columnheader', { name: 'Força' })).toHaveAttribute('aria-sort', 'ascending');
    const search = screen.getByRole('searchbox', { name: 'Buscar jogador ou clube' });
    await user.type(search, club.name);
    expect(await within(screen.getByRole('table', { name: 'Jogadores no mercado' })).findAllByText(club.name)).toHaveLength(20);
    await user.clear(search);
    await user.type(search, club.squad[0].name);
    expect(await screen.findAllByRole('button', { name: club.squad[0].name })).not.toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'País do clube' }), 'ARG');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Campeonato' }), club.leagueId!);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Clube' }), club.id);
    expect(screen.getByRole('table', { name: 'Jogadores no mercado' })).toHaveTextContent(club.squad[0].name);
  });

  it('pagina propostas, recusa pelo painel e recupera a resposta no filtro de histórico', async () => {
    const career = start();
    const offer = career.systems.offers[0];
    useGameStore.setState({ systems: { ...career.systems, offers: Array.from({ length: 20 }, (_, index) => ({ ...offer, id: `test-${index}`, playerName: `Jogador ${index + 1}` })) } });
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Propostas recebidas' }));
    const offers = screen.getByRole('table', { name: 'Propostas recebidas' });
    expect(within(offers).getAllByRole('row')).toHaveLength(11);
    await user.click(screen.getByRole('button', { name: 'Próxima página' }));
    await user.click(within(offers).getByRole('button', { name: 'Analisar proposta por Jogador 11' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Recusar' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'rejected');
    expect(screen.getByRole('table', { name: 'Propostas recebidas' })).toHaveTextContent('Jogador 11');
    expect(useGameStore.getState().systems.offers.filter((item) => item.status === 'rejected')).toHaveLength(1);
  });

  it('mantém o rascunho na interface e descarta-o quando o usuário troca de clube', async () => {
    const career = startWithGap();
    const candidate = marketRadar(career).recommendations[0].player;
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Ver jogadores recomendados' }));
    await user.click(screen.getAllByRole('button', { name: candidate.name })[0]);
    await user.click(screen.getByRole('button', { name: 'Comprar jogador' }));
    await user.click(screen.getByRole('button', { name: 'Fechar jogador' }));
    await user.click(screen.getByRole('button', { name: 'Minhas negociações' }));
    expect(screen.getByText(/Rascunho/)).toBeVisible();
    expect(useGameStore.getState().systems.transfers).toEqual(career.systems.transfers);
    const unemployed = dismissCoach(careerOf(useGameStore.getState()), 'performance');
    act(() => {
      useGameStore.setState(unemployed);
      useGameStore.getState().acceptJob(availableJobs(unemployed)[0].id);
      useGameStore.getState().navigate('market');
    });
    if (!screen.queryByText('Suas negociações em preparação aparecerão aqui.')) await user.click(screen.getByRole('button', { name: 'Minhas negociações' }));
    expect(screen.queryByText(/Rascunho/)).not.toBeInTheDocument();
  });

  it('busca jovens e usa a estimativa do motor no painel de observação', async () => {
    start();
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Jovens Promessas' }));
    const table = screen.getByRole('table', { name: 'Jovens de outros clubes' });
    const row = within(table).getAllByRole('row')[1];
    const name = within(row).getByRole('button').textContent!;
    await user.type(screen.getByRole('searchbox', { name: 'Buscar jovem ou clube' }), name);
    await user.click((await screen.findAllByRole('button', { name }))[0]);
    const drawer = within(screen.getByRole('dialog', { name }));
    expect(drawer.getByText(/35% de confiança/)).toBeVisible();
    await user.click(drawer.getByRole('button', { name: /Solicitar observação/ }));
    expect(drawer.getByText(/53% de confiança/)).toBeVisible();
    expect(useGameStore.getState().systems.youthReports?.[0].level).toBe(1);
  });
});
