// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { App } from '../../src/ui/App';
import { initialGameData, useGameStore } from '../../src/ui/store/gameStore';
import { decodeSave } from '../../src/engine/save/save';

afterEach(() => {
  cleanup();
  localStorage.clear();
  useGameStore.setState(initialGameData);
});

it('abre a pirâmide pelo menu e usa a classificação, o calendário e a rodada ao vivo do FootBR', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Novo jogo' }));
  await user.click(screen.getByRole('button', { name: 'Desmarcar todas' }));
  await user.click(screen.getByRole('checkbox', { name: /LaLiga, Segunda División e Primera Federación/ }));
  expect(screen.getByText(/3 ligas · 82 clubes/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Escolher clube' }));
  const picker = await screen.findByRole('combobox', { name: 'Liga / Competição' });
  await user.selectOptions(picker, 'ESP-3');
  const clubs = screen.getAllByRole('button', { name: /^Assumir / });
  expect(clubs).toHaveLength(40);
  await user.click(clubs[0]);
  await user.click(screen.getByRole('button', { name: 'Classificação' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Grupo' }), 'Grupo 2');
  const table = within(screen.getByRole('table', { name: 'Classificação completa' }));
  expect(table.getAllByTitle('Acesso direto')).toHaveLength(1);
  expect(table.getAllByTitle('Zona de playoffs')).toHaveLength(4);
  expect(table.getAllByTitle('Rebaixamento')).toHaveLength(5);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Campeonato' }), 'ESP-1');
  expect(table.getAllByTitle('Vaga projetada · Champions League')).toHaveLength(4);
  await user.click(screen.getByRole('button', { name: 'Calendário' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Competição' }), 'ESP-3');
  expect(screen.getByRole('combobox', { name: 'Temporada' })).toHaveTextContent('2027/28');
  await user.selectOptions(screen.getByRole('combobox', { name: 'Grupo' }), 'Grupo 1');
  expect(screen.getByRole('combobox', { name: 'Grupo' })).toHaveValue('Grupo 1');
  cleanup();
  const game = useGameStore.getState();
  game.sponsor('raiz');
  game.kickOff();
  const live = useGameStore.getState().live!;
  expect(live.fixtures).toHaveLength(20);
  expect(new Set(Object.values(live.kickoffs)).size).toBe(1);
  expect(useGameStore.getState().error).toBeNull();
  expect(decodeSave(game.exportGame()!).career.source?.fictionalClubs).toBe(92);
}, 30_000);
