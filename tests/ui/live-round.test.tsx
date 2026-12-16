// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createCareer } from '../../src/engine/career/career';
import { managedCup } from '../../src/engine/career/cup';
import { liveRoundScores, recordedRoundScores, simultaneousCompetitions } from '../../src/engine/career/liveRound';
import { worldLeagues } from '../../src/engine/career/world';
import { managedRoundMatch } from '../../src/engine/league/season';
import { decodeSave } from '../../src/engine/save/save';
import { App } from '../../src/ui/App';
import { careerOf, initialGameData, useGameStore } from '../../src/ui/store/gameStore';

if (!HTMLDialogElement.prototype.showModal) {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } },
  });
}

const game = useGameStore.getState;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const board = (final = false) => within(screen.getByRole('list', { name: final ? 'Resultados da rodada' : 'Confrontos da rodada' }));

beforeEach(() => { localStorage.clear(); useGameStore.setState(initialGameData); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

function selectClub(index = 7) {
  game().selectTeam(game().league!.teams[index].id);
  game().sponsor('raiz');
}

function tickUntil(clock: number) {
  act(() => {
    while (game().live && game().live!.clock < clock && !game().paused) game().tickMatch();
  });
}

it('acompanha dez jogos, pausa no intervalo, aplica duas trocas aos 60 e recarrega todos os placares aos 75', () => {
  vi.useFakeTimers();
  game().startCustomGame(createCareer(42));
  selectClub();
  game().kickOff();
  const teamId = game().selectedTeamId!;
  expect(game().live!.fixtures[0].homeTeamId).not.toBe(teamId);
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Rodada ao Vivo' })).toBeVisible();
  expect(board().getAllByRole('button')).toHaveLength(10);
  expect(board().getAllByRole('button')[0]).toHaveAccessibleName(/^Seu jogo/);
  for (const row of board().getAllByRole('button')) expect(row).toHaveAccessibleName(/0 – 0.*0′/);
  expect(screen.queryByRole('region', { name: 'Modo Técnico' })).not.toBeInTheDocument();
  for (const speed of [1, 2, 4, 8]) {
    const clock = game().live!.clock;
    click(`${speed}×`);
    expect(screen.getByRole('button', { name: `${speed}×` })).toHaveAttribute('aria-pressed', 'true');
    act(() => vi.advanceTimersByTime(700 / speed));
    expect(game().live!.clock).toBe(clock + 1);
    expect(game().live!.games.every(({ minute }) => minute === clock + 1)).toBe(true);
  }

  tickUntil(46);
  expect(game().live!.clock).toBe(45);
  expect(game().paused).toBe(true);
  expect(screen.getByRole('heading', { name: 'Intervalo — 45 minutos' })).toBeVisible();
  const halftime = liveRoundScores(game().live!);
  act(() => vi.advanceTimersByTime(1000));
  expect(liveRoundScores(game().live!)).toEqual(halftime);
  expect(halftime.some((match) => match.events.some((event) => event.type === 'goal'))).toBe(true);
  expect(within(screen.getByRole('list', { name: 'Eventos dos outros jogos' })).getAllByText(/^Gol de /).length).toBeGreaterThan(0);
  const opponentRow = halftime.find((match) => match.homeTeamId !== teamId && match.awayTeamId !== teamId && match.score!.home + match.score!.away > 0)!;
  expect(board().getAllByRole('button').some((row) => row.getAttribute('aria-label')!.includes(`${opponentRow.score!.home} – ${opponentRow.score!.away}`))).toBe(true);
  click('Iniciar segundo tempo');
  tickUntil(60);
  click('Pausar partida');
  const paused = game().live;
  act(() => vi.advanceTimersByTime(1500));
  expect(game().live).toBe(paused);
  expect(screen.getByRole('heading', { name: 'Partida pausada' })).toBeVisible();
  for (let sub = 0; sub < 2; sub++) {
    const outgoing = screen.getByRole('combobox', { name: 'Sai' });
    fireEvent.change(outgoing, { target: { value: within(outgoing).getAllByRole('option')[1].getAttribute('value') } });
    const incoming = screen.getByRole('combobox', { name: 'Entra' });
    fireEvent.change(incoming, { target: { value: within(incoming).getAllByRole('option')[1].getAttribute('value') } });
    click('Confirmar substituição');
  }
  fireEvent.change(screen.getByRole('combobox', { name: 'Marcação em campo' }), { target: { value: 'high' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Postura em campo' }), { target: { value: 'attacking' } });
  expect(game().commands.map(({ type, minute }) => [type, minute])).toEqual([
    ['substitution', 60], ['substitution', 60], ['marking', 60], ['style', 60],
  ]);
  click('Retomar partida');
  expect(screen.queryByRole('region', { name: 'Modo Técnico' })).not.toBeInTheDocument();
  tickUntil(75);
  const at75 = game().live!;
  const expected = liveRoundScores(at75);
  expect(expected.every(({ minute }) => minute === 75)).toBe(true);

  act(() => {
    game().saveGame(1);
    useGameStore.setState(initialGameData);
    game().loadGame(1);
  });
  expect(game().error).toBeNull();
  expect(game().paused).toBe(true);
  expect(liveRoundScores(game().live!)).toEqual(expected);
  expect(managedRoundMatch(game().live!, teamId)).toEqual(managedRoundMatch(at75, teamId));
  expect(screen.getByRole('combobox', { name: 'Marcação em campo' })).toHaveValue('high');
  click('Simular até o fim');
  expect(screen.getByRole('heading', { name: 'Fim da Rodada' })).toBeVisible();
  expect(board(true).getAllByRole('button')).toHaveLength(10);
  expect(screen.queryByRole('heading', { name: /Classificação após a rodada|Artilheiros da rodada|Resumo ·/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('table', { name: 'Classificação completa' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Próxima rodada' })).toBeEnabled();
  click('Ver classificação');
  const standings = within(screen.getByRole('dialog', { name: 'Classificação' }));
  expect(standings.getByRole('table', { name: 'Classificação completa' })).toHaveTextContent('VOCÊ');
  fireEvent.click(standings.getByRole('button', { name: 'Fechar classificação' }));
  expect(screen.queryByRole('dialog', { name: 'Classificação' })).not.toBeInTheDocument();
  expect(game().league!.standings.every((row) => row.played === 1)).toBe(true);
  const results = game().league;
  act(() => game().finishMatchNow());
  expect(game().league).toBe(results);
});

it('filtra competições internacionais já processadas pelo calendário sem vazar resultados e preserva horários no JSON', () => {
  game().startNewGame(42, ['ENG-1', 'ESP-1', 'ITA-1', 'FRA-1', 'POR-1', 'GER-1']);
  selectClub();
  const league = game().league!;
  const managedId = game().selectedTeamId!;
  const first = league.schedule[0];
  const later = first.matches.find((match) => match.homeTeamId !== managedId && match.awayTeamId !== managedId)!;
  useGameStore.setState({ league: { ...league, schedule: [{ ...first, matches: first.matches.map((match) => ({ ...match, kickoffMinute: match === later ? 830 : 800 })) }, ...league.schedule.slice(1)] } });
  game().kickOff();
  const { live, settings } = game();
  expect(live!.games).toHaveLength(10);
  expect(live!.games.filter((match) => !match.config.compact)).toHaveLength(1);
  expect(live!.clock).toBe(800);
  expect(liveRoundScores(live!).find(({ id }) => id === later.id)).toMatchObject({ status: 'scheduled', score: null });
  const background = simultaneousCompetitions(careerOf(game()), settings!.day, league.id);
  expect(background.length).toBeGreaterThanOrEqual(3);
  const rival = background[0];
  const rivalResults = rival.matches;
  render(<App />);
  expect(screen.getByLabelText('Relógio da rodada')).toHaveTextContent('13:20');
  expect(board().getByRole('button', { name: /Agendado · 13:50/ })).toBeVisible();
  const filter = screen.getByRole('combobox', { name: 'Competição' });
  fireEvent.change(filter, { target: { value: rival.id } });
  expect(board().getAllByRole('button')).toHaveLength(rival.matches.length + 1);
  expect(board().getAllByRole('button')[0]).toHaveAccessibleName(/^Seu jogo/);
  expect(board().getAllByRole('button').slice(1).every((row) => row.getAttribute('aria-label')?.includes('0 – 0'))).toBe(true);
  tickUntil(821);
  expect(screen.getByLabelText('Relógio da rodada')).toHaveTextContent('13:41');
  const projected = recordedRoundScores(rivalResults, 821, 800);
  for (const [index, score] of projected.entries()) {
    expect(board().getAllByRole('button')[index + 1]).toHaveAccessibleName(new RegExp(`${score.score!.home} – ${score.score!.away}.*21′`));
  }

  const raw = game().exportGame()!;
  expect(decodeSave(raw).career.league.schedule[0].matches.find(({ id }) => id === later.id)?.kickoffMinute).toBe(830);
  act(() => {
    useGameStore.setState(initialGameData);
    game().importGame(raw);
  });
  expect(game().error).toBeNull();
  expect(game().live!.clock).toBe(821);
  expect(liveRoundScores(game().live!).find(({ id }) => id === later.id)).toMatchObject({ status: 'scheduled', score: null });
  click('Simular até o fim');
  const settled = worldLeagues(careerOf(game())).find(({ id }) => id === rival.id)!;
  expect(settled.schedule.find(({ day }) => day === settings!.day)?.matches).toEqual(rivalResults);
  expect(settled.standings.every(({ played }) => played === 1)).toBe(true);
});

it('mantém todos os jogos da etapa estadual e classifica um clube por confronto', () => {
  game().startNewGame(42);
  selectClub();
  game().kickOff();
  const { live, liveCompetition } = game();
  expect(liveCompetition).toBe('state');
  render(<App />);
  expect(board().getAllByRole('button')).toHaveLength(live!.fixtures.length);
  click('Simular até o fim');
  const cup = managedCup(careerOf(game()), 'state')!;
  const matches = cup.rounds[0].matches;
  expect(board(true).getAllByRole('button')).toHaveLength(matches.length);
  for (const match of matches) {
    expect([match.homeTeamId, match.awayTeamId]).toContain(match.winnerTeamId);
    if (match.score!.home === match.score!.away) expect(match.penalties).toBeDefined();
  }
  expect(cup.rounds[1].matches[0]).toMatchObject({ status: 'scheduled' });
});
