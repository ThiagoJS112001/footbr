// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { availableJobs } from '../../src/engine/career/board';
import { createCareer } from '../../src/engine/career/career';
import { coachOf, dismissCoach, offeredSalary, setCoach } from '../../src/engine/career/coach';
import { ownTeam } from '../../src/engine/career/world';
import { simulateCareerEvent } from '../../src/engine/career/progression';
import { App } from '../../src/ui/App';
import { careerOf, initialGameData, useGameStore } from '../../src/ui/store/gameStore';
import { currency } from '../../src/ui/utils';

beforeEach(() => { localStorage.clear(); useGameStore.setState(initialGameData); });
afterEach(cleanup);

function start() {
  useGameStore.getState().startCustomGame(createCareer(42));
  const state = useGameStore.getState();
  state.selectTeam(state.league!.teams[0].id);
  state.navigate('coach');
  return careerOf(useGameStore.getState());
}

describe('Minha Carreira', () => {
  it('mostra três abas, edita o nome no cabeçalho e exibe passagens e premiações registradas', async () => {
    const career = start();
    const team = ownTeam(career);
    const club = { teamId: team.id, teamName: team.name };
    const runner = career.league.teams[1];
    const coach = coachOf(career);
    const experienced = setCoach(career, { ...coach, stints: [{ ...coach.stints[0], games: 3, wins: 2, draws: 1, titles: [career.league.name] }] });
    useGameStore.setState({ systems: { ...experienced.systems, competitionAwards: [{
      id: career.league.id, season: 1, name: career.league.name, kind: 'league', division: team.division,
      champion: club, runnerUp: { teamId: runner.id, teamName: runner.name }, promoted: [], relegated: [],
      players: [], selection: null, coach: { ...club, name: coach.name, user: true, position: 1, expected: 4, games: 3, pointsRate: .78 },
    }] } });
    render(<App />);
    const user = userEvent.setup();
    const tabs = within(screen.getByRole('tablist', { name: 'Seções da Minha Carreira' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Minha Trajetória', 'Mercado de Técnicos', 'Vida do Treinador']);
    expect(screen.getByRole('heading', { name: 'Linha do tempo profissional' })).toBeInTheDocument();
    expect(screen.getByText('3 J · 2 V · 1 E · 0 D')).toBeInTheDocument();
    expect(screen.getByText(`Melhor Técnico · ${career.league.name}`)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar nome do treinador' }));
    const name = screen.getByRole('textbox', { name: 'Nome do treinador' });
    await user.clear(name);
    await user.type(name, 'Joana Silva');
    await user.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect(screen.getByRole('heading', { name: 'Joana Silva' })).toBeVisible();
    expect(useGameStore.getState().systems.coach?.name).toBe('Joana Silva');
    await user.click(tabs[0]);
    await user.keyboard('{ArrowRight}');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveFocus();
  });

  it('mostra as propostas após a demissão e aceita uma contraproposta sem reiniciar a trajetória', async () => {
    const initial = start();
    const career = dismissCoach(setCoach(initial, { ...coachOf(initial), reputation: 82 }), 'performance');
    useGameStore.setState(career);
    const offer = availableJobs(career)[0];
    const base = offeredSalary(offer);
    render(<App />);
    const user = userEvent.setup();
    expect(screen.getByText('Demissão por desempenho')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Propostas recebidas' })).toBeVisible();
    const card = screen.getByRole('heading', { name: offer.name }).closest('article')!;
    expect(within(card).getByText(currency(base).replace(/\s/g, ' '))).toBeVisible();
    await user.click(within(card).getByText('Detalhes da proposta'));
    expect(within(card).getByText(/0 jogos · 0 pontos/)).toBeVisible();
    await user.click(within(card).getByRole('button', { name: 'Negociar salário' }));
    const input = within(card).getByRole('spinbutton', { name: 'Salário semanal (R$)' });
    await user.clear(input);
    await user.type(input, String(base + 100));
    await user.click(within(card).getByRole('button', { name: 'Enviar contraproposta' }));
    const hired = useGameStore.getState();
    expect(hired.selectedTeamId).toBe(offer.id);
    expect(hired.systems.coach?.salary).toBe(base + 100);
    expect(hired.systems.coach?.stints.map((stint) => stint.teamId)).toEqual([initial.selectedTeamId, offer.id]);
  });

  it('exibe aposta e extrato e preserva ambos no slot automático, no manual e na exportação', async () => {
    const career = start();
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Vida do Treinador' }));
    await user.click(screen.getByRole('heading', { name: 'Apostas fictícias' }));
    await user.click(screen.getByRole('button', { name: 'Aceitar risco e apostar' }));
    const statement = screen.getByRole('table', { name: 'Extrato financeiro pessoal' });
    expect(within(statement).getByText(/Aposta fictícia · /)).toBeVisible();
    const bets = screen.getByRole('table', { name: 'Histórico de apostas fictícias' });
    expect(within(bets).getByText(career.league.name)).toBeVisible();
    expect(within(bets).getByText('Pendente')).toBeVisible();
    const state = useGameStore.getState();
    const data = state.exportGame()!;
    const coach = state.systems.coach;
    state.saveGame(1);
    cleanup();
    for (const restore of [() => state.loadGame(0), () => state.loadGame(1), () => state.importGame(data)]) {
      useGameStore.setState(initialGameData);
      restore();
      expect(useGameStore.getState().error).toBeNull();
      expect(useGameStore.getState().systems.coach).toEqual(coach);
    }
  });

  it('exibe o pagamento no extrato do clube após retirar o planejamento rápido', async () => {
    const career = start();
    useGameStore.setState(simulateCareerEvent(career, null).career);
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Finanças' }));
    expect(screen.getByRole('heading', { name: 'Folha mensal dos jogadores' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Planejamento rápido' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver extrato' }));
    expect(screen.getByRole('table', { name: 'Extrato financeiro' })).toHaveTextContent('Salário da comissão técnica');
  });

  it('mostra inelegibilidade, histórico disciplinar e ausência de abordagens durante a suspensão', async () => {
    const initial = start();
    const restricted = setCoach(initial, { ...coachOf(initial), integrity: 12, suspendedUntil: 4,
      incidents: [{ week: 0, kind: 'suspicion', text: 'Suspeita registrada.' }, { week: 0, kind: 'investigation', text: 'Infração registrada.' }] });
    useGameStore.setState(dismissCoach(restricted, 'discipline'));
    render(<App />);
    const user = userEvent.setup();
    expect(screen.getByRole('status')).toHaveTextContent('Temporariamente inelegível para contratação');
    expect(screen.getByRole('status')).toHaveTextContent('4 semanas restantes');
    await user.click(screen.getByRole('button', { name: 'Avançar uma semana' }));
    expect(useGameStore.getState().systems.coach?.integrity).toBe(14);
    await user.click(screen.getByRole('tab', { name: 'Vida do Treinador' }));
    await user.click(screen.getByRole('heading', { name: 'Integridade e disciplina' }));
    await user.click(screen.getByRole('heading', { name: 'Apostas fictícias' }));
    const history = screen.getByRole('table', { name: 'Ocorrências disciplinares' });
    for (const item of ['Suspeita', 'Infração comprovada', 'Demissão disciplinar']) {
      expect(within(history).getByText(item)).toBeVisible();
    }
    expect(screen.getByText(/Nenhuma oportunidade disponível neste momento/)).toBeVisible();
  });
});
