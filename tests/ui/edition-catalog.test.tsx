// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/ui/App';
import { careerOf, initialGameData, saveKey, useGameStore } from '../../src/ui/store/gameStore';
import { closeLeagueRound } from '../../src/engine/league/phases';
import { allWorldLeagues, worldTeams } from '../../src/engine/career/world';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  useGameStore.setState(initialGameData);
});

it('retoma a carreira padrão de 13 ligas no automático, nos três slots e no JSON', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Novo jogo' }));
  expect(screen.getAllByRole('checkbox').every((checkbox) => (checkbox as HTMLInputElement).checked)).toBe(true);
  expect(screen.getByText(/13 ligas · 364 clubes/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Escolher clube' }));
  await user.click((await screen.findAllByRole('button', { name: /^Assumir / }))[0]);
  const state = useGameStore.getState;
  const initial = careerOf(state());
  expect(initial.systems.sponsors).toHaveLength(363);
  expect(state().saveStatus).toBe('Salvo automaticamente');
  expect(localStorage.getItem(saveKey())).toBeTruthy();
  cleanup();
  useGameStore.setState(initialGameData);
  state().loadGame();
  expect(state().error).toBeNull();
  expect(state().systems.sponsors).toEqual(initial.systems.sponsors);

  state().renameCoach('Treinadora FootBR');
  state().sponsor('raiz');
  await state().advanceRound();
  expect(state().error).toBeNull();
  state().kickOff();
  state().tickMatch();
  state().togglePause();
  state().changeStyle('attacking');
  const progress = state().live;
  const expected = careerOf(state());
  const commands = state().commands;
  expect(progress?.games.some(({ minute }) => minute === 1)).toBe(true);
  expect(commands).toEqual([{ type: 'style', minute: 1, style: 'attacking' }]);
  expect(expected.systems.sponsors).toHaveLength(364);
  expect(expected.settings?.activeLeagueIds).toHaveLength(13);
  expect(worldTeams(expected)).toHaveLength(448);
  expect(state().saveStatus).toBe('Salvo automaticamente');

  function checkRestored() {
    expect(state().error).toBeNull();
    const restored = careerOf(state());
    expect(restored.settings).toEqual(expected.settings);
    expect(worldTeams(restored)).toEqual(worldTeams(expected));
    expect(allWorldLeagues(restored).map(({ schedule }) => schedule)).toEqual(allWorldLeagues(expected).map(({ schedule }) => schedule));
    expect(restored.systems.coach).toEqual(expected.systems.coach);
    expect(restored.systems.sponsors).toEqual(expected.systems.sponsors);
    expect(state().live).toEqual(progress);
    expect(state().commands).toEqual(commands);
  }

  const exported = state().exportGame()!;
  for (const slot of [0, 1, 2, 3]) {
    if (slot) {
      state().saveGame(slot);
      expect(state().saveStatus).toBe(`Salvo no slot ${slot}`);
    }
    useGameStore.setState(initialGameData);
    state().loadGame(slot);
    checkRestored();
    if (slot) localStorage.removeItem(saveKey(slot));
  }
  useGameStore.setState(initialGameData);
  state().importGame(exported);
  checkRestored();
}, 30000);

it('recusa um contrato duplicado sem substituir o último save recuperável', async () => {
  const state = useGameStore.getState;
  await state().startEditionGame(['BR-A'], 20270301);
  state().selectTeam(state().league!.teams[0].id);
  const stored = localStorage.getItem(saveKey());
  const systems = state().systems;
  const sponsors = systems.sponsors!;
  expect(stored).toBeTruthy();
  useGameStore.setState({ systems: { ...systems, sponsors: [...sponsors, sponsors[0]] } });
  state().saveGame();
  expect(state().saveStatus).toBe('Falha ao salvar');
  expect(state().error).toContain('Patrocínios inconsistentes');
  expect(localStorage.getItem(saveKey())).toBe(stored);
  useGameStore.setState(initialGameData);
  state().loadGame();
  expect(state().systems.sponsors).toEqual(sponsors);
}, 15000);

it('abre pelo menu, escolhe uma liga, exibe escudos locais e retoma uma partida em andamento', async () => {
  const request = vi.fn().mockRejectedValue(new Error('Sem conexão.'));
  vi.stubGlobal('fetch', request);
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Novo jogo' }));
  expect(screen.getByText('FootBR 2027 · Catálogo provisório')).toBeInTheDocument();
  expect(screen.getAllByRole('checkbox')).toHaveLength(11);
  await user.click(screen.getByRole('button', { name: 'Desmarcar todas' }));
  expect(screen.getByRole('button', { name: 'Escolher clube' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: /Bundesliga/ }));
  await user.click(screen.getByRole('button', { name: 'Escolher clube' }));
  const clubs = await screen.findAllByRole('button', { name: /^Assumir / });
  expect(clubs).toHaveLength(18);
  expect(clubs[0].querySelector('img')).toHaveAttribute('src', '/escudos/footbr-2027/provisorio.png');
  await user.click(clubs[0]);
  expect(screen.getByRole('heading', { name: 'Central do Clube' })).toBeInTheDocument();
  const store = useGameStore.getState();
  cleanup();
  store.sponsor('raiz');
  store.kickOff();
  store.tickMatch();
  store.togglePause();
  store.changeStyle('attacking');
  store.saveGame(1);
  useGameStore.setState(initialGameData);
  store.loadGame(1);
  const restored = useGameStore.getState();
  expect(restored.error).toBeNull();
  expect(restored.live?.games[0]?.minute).toBe(1);
  expect(restored.commands).toContainEqual({ type: 'style', minute: 1, style: 'attacking' });
  expect(restored.source?.edition?.status).toBe('provisional');
  expect(request).not.toHaveBeenCalled();
}, 30000);

it('permite assumir um clube da Série D e filtrar os grupos nas telas existentes', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Novo jogo' }));
  await user.click(screen.getByRole('button', { name: 'Desmarcar todas' }));
  await user.click(screen.getByRole('checkbox', { name: /Brasileirão Série D/ }));
  await user.click(screen.getByRole('button', { name: 'Escolher clube' }));
  const clubs = await screen.findAllByRole('button', { name: /^Assumir / });
  expect(clubs).toHaveLength(96);
  await user.click(clubs[0]);
  await user.click(screen.getByRole('button', { name: 'Classificação' }));
  const group = screen.getByRole('combobox', { name: 'Grupo' });
  expect(group.querySelectorAll('option')).toHaveLength(16);
  await user.selectOptions(group, 'A16');
  expect(screen.getByRole('heading', { name: 'Classificação · A16' })).toBeInTheDocument();
  expect(screen.getByText('Classificação para o mata-mata')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Calendário' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Competição' }), 'BR-D');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Grupo' }), 'A16');
  expect(screen.getByRole('combobox', { name: 'Grupo' })).toHaveValue('A16');
}, 30000);

it('mostra as zonas e os confrontos de acesso da Série B nas telas existentes', async () => {
  const user = userEvent.setup();
  const store = useGameStore.getState();
  const seed = 67;
  await store.startEditionGame(['BR-A', 'BR-B', 'BR-C'], seed);
  const draft = useGameStore.getState();
  const seriesB = draft.otherLeague!;
  store.selectTeam(seriesB.teams[0].id);
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Classificação' }));
  const table = within(screen.getByRole('table', { name: 'Classificação completa' }));
  expect(table.getAllByTitle('Acesso direto')).toHaveLength(2);
  expect(table.getAllByTitle('Zona de playoffs')).toHaveLength(4);
  expect(table.getAllByTitle('Permanência')).toHaveLength(10);
  expect(table.getAllByTitle('Rebaixamento')).toHaveLength(4);
  let division = useGameStore.getState().league!;
  for (const { round } of seriesB.schedule) {
    const schedule = division.schedule.map((stage) => stage.round === round ? { ...stage,
      matches: stage.matches.map((match) => ({ ...match, status: 'finished' as const, score: { home: 0, away: 0 } })),
    } : stage);
    division = closeLeagueRound({ ...division, schedule }, round, seed);
  }
  act(() => useGameStore.setState({ league: division }));
  await user.click(screen.getByRole('button', { name: 'Calendário' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Competição' }), 'BR-B');
  expect(screen.getByRole('heading', { name: 'Chaveamento' })).toBeInTheDocument();
  expect(screen.getByText('2 confrontos')).toBeInTheDocument();
}, 30000);
