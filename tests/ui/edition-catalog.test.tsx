// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../../src/ui/App';
import { initialGameData, saveKey, useGameStore } from '../../src/ui/store/gameStore';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem(saveKey());
  localStorage.removeItem(saveKey(1));
  useGameStore.setState(initialGameData);
});

it('abre pelo menu, escolhe uma liga, exibe escudos locais e retoma uma partida em andamento', async () => {
  const request = vi.fn().mockRejectedValue(new Error('Sem conexão.'));
  vi.stubGlobal('fetch', request);
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('button', { name: 'Experimentar catálogo local' }));
  expect(screen.getByText('FootBR 2027 · Catálogo provisório')).toBeInTheDocument();
  expect(screen.getAllByRole('checkbox')).toHaveLength(10);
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
