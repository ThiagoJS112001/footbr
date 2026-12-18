// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createCareer } from '../../src/engine/career/career';
import { ownTeam, replaceTeams } from '../../src/engine/career/world';
import { formationSlots, lineupSlotIds } from '../../src/engine/league/lineup';
import { positionFit } from '../../src/engine/models/positionCompatibility';
import { App } from '../../src/ui/App';
import { careerOf, initialGameData, useGameStore } from '../../src/ui/store/gameStore';

beforeEach(() => { localStorage.clear(); useGameStore.setState(initialGameData); });
afterEach(cleanup);

it('centraliza os controles em duas abas e atualiza força, condição e desgaste dos titulares', async () => {
  const store = useGameStore.getState();
  store.startCustomGame(createCareer(42));
  store.selectTeam(useGameStore.getState().league!.teams[0].id);
  store.sponsor('raiz');
  store.autoLineup();
  store.navigate('lineup');
  const career = careerOf(useGameStore.getState());
  const team = ownTeam(career);
  const lineup = career.lineup!;
  const keeper = team.squad.find((player) => player.id === lineup.starterIds[0])!;
  const striker = team.squad.find((player) => player.primaryPosition === 'ST' && lineup.starterIds.includes(player.id))!;
  const reserve = team.squad.find((player) => lineup.substituteIds.includes(player.id) && player.primaryPosition === 'GK')!;
  const fatiguedTeam = { ...team, squad: team.squad.map((player) => ({
    ...player,
    fitness: player.id === keeper.id ? 49 : player.id === striker.id ? 67 : lineup.starterIds.includes(player.id) ? 75 : player.id === reserve.id ? 95 : 10,
    morale: 82,
  })) };
  useGameStore.setState(replaceTeams(career, [fatiguedTeam]));

  render(<App />);
  const user = userEvent.setup();
  const tabs = within(screen.getByRole('tablist', { name: 'Preparação da partida' }));
  const lineupTab = tabs.getByRole('tab', { name: 'Escalação' });
  const tacticsTab = tabs.getByRole('tab', { name: 'Tática e Instruções' });
  expect(tabs.getAllByRole('tab')).toHaveLength(2);
  expect(lineupTab).toHaveAttribute('aria-selected', 'true');
  const strategy = within(screen.getByRole('tabpanel', { name: 'Escalação' }));
  expect(strategy.getByRole('heading', { name: 'Estratégia da equipe' })).toBeVisible();
  expect(within(strategy.getByRole('combobox', { name: 'Formação' })).getAllByRole('option')).toHaveLength(10);
  await user.selectOptions(strategy.getByRole('combobox', { name: 'Marcação' }), 'high');
  expect(strategy.getByRole('combobox', { name: 'Marcação' })).toHaveAccessibleDescription(/risco de cartões/);
  expect(screen.getByRole('table', { name: 'Reservas' })).toBeVisible();

  const indicators = within(screen.getByLabelText('Indicadores dos titulares'));
  const original = indicators.getByText('Força média original').nextElementSibling;
  const effective = indicators.getByText('Força média em campo').nextElementSibling;
  const originalStrength = original!.textContent;
  const initialEffective = Number(effective!.textContent);
  expect(indicators.getByRole('progressbar', { name: 'Condição média' })).toHaveAttribute('value', '72');
  expect(indicators.getByRole('progressbar', { name: 'Moral' })).toHaveAttribute('value', '82');
  act(() => store.pickPlayer(0, striker.id));
  const improvised = useGameStore.getState().lineup!;
  const slots = formationSlots(improvised.tactic.formation);
  const strengths = lineupSlotIds(improvised, fatiguedTeam.squad).map((id, index) => positionFit(fatiguedTeam.squad.find((player) => player.id === id)!, slots[index]).effective);
  const expectedEffective = Math.round(strengths.reduce((sum, rating) => sum + rating, 0) / 11);
  expect(expectedEffective).toBeLessThan(initialEffective);
  expect(effective).toHaveTextContent(String(expectedEffective));
  expect(original).toHaveTextContent(originalStrength!);

  lineupTab.focus();
  await user.keyboard('{ArrowRight}');
  expect(tacticsTab).toHaveFocus();
  expect(tacticsTab).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByRole('img', { name: /Campo tático/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Estratégia da equipe' })).not.toBeInTheDocument();
  expect(screen.getByText('Atenção')).toBeVisible();
  expect(screen.getByText('2 titulares abaixo de 70%')).toBeVisible();
  const fatigue = screen.getByText('Ver jogadores cansados');
  const details = fatigue.closest('details')!;
  expect(details).not.toHaveAttribute('open');
  await user.click(fatigue);
  const rows = within(details).getAllByRole('listitem');
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent(`${keeper.name}ATA49%`);
  expect(rows[1]).toHaveTextContent(`${striker.name}GOL67%`);
  await user.click(fatigue);
  expect(details).not.toHaveAttribute('open');
  await user.click(screen.getByRole('button', { name: 'Revisar escalação' }));
  expect(lineupTab).toHaveFocus();
  expect(screen.getByRole('img', { name: /Campo tático/ })).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Marcação' })).toHaveValue('high');
  act(() => store.pickPlayer(0, reserve.id));
  expect(indicators.getByRole('progressbar', { name: 'Condição média' })).toHaveAttribute('value', '74');
  await user.click(tacticsTab);
  expect(screen.getByText('1 titular abaixo de 70%')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Escalar automaticamente' })).toBeEnabled();
});

it('consulta resultados registrados e começa uma partida internacional pela aba tática', async () => {
  const store = useGameStore.getState();
  store.startNewGame(42, ['GER-1']);
  store.selectTeam(useGameStore.getState().league!.teams[0].id);
  store.sponsor('raiz');
  store.navigate('lineup');
  render(<App />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('tab', { name: 'Tática e Instruções' }));
  expect(screen.getByRole('heading', { name: /Relatório do adversário/ })).toBeVisible();
  expect(screen.getByText(/disponíveis após os primeiros jogos/)).toBeVisible();
  expect(screen.queryByText('Força estimada')).not.toBeInTheDocument();

  await act(async () => { await store.advanceRound(); });
  act(() => store.navigate('lineup'));
  await user.click(screen.getByRole('tab', { name: 'Tática e Instruções' }));
  const report = screen.getByText(/^Relatório do adversário/);
  const details = report.closest('details')!;
  expect(details).not.toHaveAttribute('open');
  await user.click(report);
  expect(details).toHaveAttribute('open');
  expect(within(details).getByText('Formação mais usada')).toBeVisible();
  expect(within(details).getByText('Postura inicial mais comum')).toBeVisible();
  expect(within(details).getByText('Força estimada')).toBeVisible();
  expect(within(details).getByText('Desempenho recente')).toBeVisible();
  expect(within(details).getByText('Produção ofensiva')).toBeVisible();
  expect(within(details).getByText('Exposição defensiva')).toBeVisible();
  await user.click(report);
  expect(details).not.toHaveAttribute('open');
  await user.click(screen.getByRole('tab', { name: 'Escalação' }));
  await user.selectOptions(screen.getByRole('combobox', { name: 'Postura' }), 'attacking');
  await user.click(screen.getByRole('tab', { name: 'Tática e Instruções' }));
  await user.click(screen.getByRole('button', { name: 'Jogar partida' }));
  expect(screen.getByRole('heading', { name: 'Rodada ao Vivo' })).toBeVisible();
  expect(useGameStore.getState().lineup?.tactic.style).toBe('attacking');
  expect(useGameStore.getState().settings?.activeLeagueIds).toEqual(['GER-1']);
});
