// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { App } from '../../src/ui/App';
import { initialGameData, useGameStore } from '../../src/ui/store/gameStore';
import { decodeSave } from '../../src/engine/save/save';

beforeEach(() => useGameStore.setState({ ...initialGameData }));
afterEach(cleanup);

it('seleciona ligas antes de escolher um clube e abre calendário e mercado internacionais', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Novo jogo' }));
  expect(screen.getAllByRole('checkbox')).toHaveLength(10);
  expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(10);
  await user.click(screen.getByRole('button', { name: 'Desmarcar todas' }));
  expect(screen.getByRole('button', { name: 'Escolher clube' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: /Bundesliga/ }));
  await user.click(screen.getByRole('button', { name: 'Escolher clube' }));
  expect(screen.getAllByRole('button', { name: /^Assumir / })).toHaveLength(18);
  expect(within(screen.getByRole('combobox', { name: /Liga/ })).getAllByRole('option')).toHaveLength(1);
  await user.click(screen.getAllByRole('button', { name: /^Assumir / })[0]);
  expect(decodeSave(useGameStore.getState().exportGame()!).career.settings?.activeLeagueIds).toEqual(['GER-1']);
  await user.click(screen.getByRole('button', { name: 'Calendário' }));
  expect(screen.getByRole('combobox', { name: 'País' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Temporada' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Mercado' }));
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
