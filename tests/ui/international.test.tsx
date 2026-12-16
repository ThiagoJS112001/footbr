// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { App } from '../../src/ui/App';
import { initialGameData, useGameStore } from '../../src/ui/store/gameStore';
import { decodeSave } from '../../src/engine/save/save';
import { useUiStore } from '../../src/ui/store/uiStore';

if (!HTMLDialogElement.prototype.showModal) {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } },
  });
}

beforeEach(() => useGameStore.setState({ ...initialGameData }));
afterEach(cleanup);

it('explica junto da proposta quando a janela do clube está fechada', () => {
  const store = useGameStore.getState();
  store.startNewGame(42, ['BR-A']);
  store.selectTeam(useGameStore.getState().league!.teams[0].id);
  const state = useGameStore.getState();
  useGameStore.setState({ settings: { ...state.settings!, day: 61 }, screen: 'market' });
  useUiStore.setState({ marketSource: 'free', marketSelected: state.freeAgents[0].id });
  render(<App />);
  expect(screen.getByRole('button', { name: 'Comprar jogador' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Comprar jogador' })).toHaveAccessibleDescription(/fora da janela.*janeiro, fevereiro, julho, agosto/);
});

it('preserva calendário e mercado de uma carreira internacional', async () => {
  const user = userEvent.setup();
  useGameStore.getState().startNewGame(42, ['GER-1']);
  render(<App />);
  expect(screen.getAllByRole('button', { name: /^Assumir / })).toHaveLength(18);
  expect(within(screen.getByRole('combobox', { name: /Liga/ })).getAllByRole('option')).toHaveLength(1);
  await user.click(screen.getAllByRole('button', { name: /^Assumir / })[0]);
  expect(decodeSave(useGameStore.getState().exportGame()!).career.settings?.activeLeagueIds).toEqual(['GER-1']);
  await user.click(screen.getByRole('button', { name: 'Calendário' }));
  expect(screen.getByRole('combobox', { name: 'País' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Temporada' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Mercado' }));
  await user.click(screen.getByRole('button', { name: 'Filtros' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'País do clube' }), 'ENG');
  expect(screen.getByRole('option', { name: 'Premier League · Segundo plano' })).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Jogadores no mercado' })).toBeInTheDocument();
});

it('retoma o minuto e a decisão tática em um slot manual internacional', () => {
  const store = useGameStore.getState();
  store.startNewGame(42, ['GER-1']);
  store.selectTeam(useGameStore.getState().league!.teams[0].id);
  store.sponsor('raiz');
  store.kickOff();
  store.tickMatch();
  store.tickMatch();
  store.togglePause();
  store.changeStyle('attacking');
  store.saveGame(1);
  expect(useGameStore.getState().saveStatus).toBe('Salvo no slot 1');
  useGameStore.setState(initialGameData);
  store.loadGame(1);
  const state = useGameStore.getState();
  expect(state.error).toBeNull();
  expect(state.live?.games[0]?.minute).toBe(2);
  expect(state.commands).toEqual([{ type: 'style', minute: 2, style: 'attacking' }]);
  expect(state.settings?.activeLeagueIds).toEqual(['GER-1']);
});
