import { useState } from 'react';
import type { Career } from '../../engine/career/career';
import { coachBetFixtures, coachBetPayout, coachBetSeason, coachOf, coachSuspended, minimumIntegrity } from '../../engine/career/coach';
import type { CoachBet } from '../../engine/career/types';
import { worldLeagues } from '../../engine/career/world';
import type { Team } from '../../engine/models';
import { DataTable } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { useGameStore } from '../store/gameStore';
import { currency } from '../utils';
import styles from '../App.module.css';
import view from './Coach.module.css';

const picks = { home: 'Mandante', draw: 'Empate', away: 'Visitante' };
const results = { pending: 'Pendente', won: 'Ganha', lost: 'Perdida' };
const incidents = { report: 'Denúncia', suspicion: 'Suspeita', investigation: 'Infração comprovada', sanction: 'Suspensão', dismissal: 'Demissão disciplinar' } as const;
const signedCurrency = (value: number) => value > 0 ? `+ ${currency(value)}` : currency(value);
const netBet = (bet: CoachBet) => (bet.status === 'won' ? coachBetPayout(bet) : 0) - bet.stake;

export function CoachLife({ career, clubs }: { career: Career; clubs: Map<string, Team> }) {
  const { coachBet, live, isAdvancing } = useGameStore();
  const coach = coachOf(career);
  const [fixtureId, setFixtureId] = useState('');
  const [selection, setSelection] = useState<CoachBet['selection']>('home');
  const [stake, setStake] = useState(100);
  const busy = !!live || isAdvancing;
  const opportunities = coachBetFixtures(career);
  const fixture = opportunities.find((item) => item.match.id === fixtureId) ?? opportunities[0];
  const affiliated = fixture && [fixture.match.homeTeamId, fixture.match.awayTeamId].includes(career.selectedTeamId!);
  const salaries = coach.finances.filter((entry) => entry.kind === 'salary');
  const settled = coach.bets.filter((bet) => bet.status !== 'pending');
  const competitionByMatch = new Map<string, string>();
  if (coach.bets.some((bet) => !bet.competition && coachBetSeason(bet) === career.season)) {
    for (const league of worldLeagues(career)) {
      for (const round of league.schedule) for (const match of round.matches) competitionByMatch.set(match.id, league.name);
    }
  }

  return <div className={view.stack}>
    <details className={view.section} open>
      <summary><h2><Icon name="finances" size={19} />Finanças pessoais</h2></summary>
      <div className={view.sectionContent}>
        <h3>Patrimônio pessoal</h3>
        <dl className={view.facts}>
          <div><dt>Saldo pessoal fictício</dt><dd>{currency(coach.cash)}</dd></div>
          <div><dt>Salário semanal</dt><dd>{currency(coach.salary)}</dd></div>
          <div><dt>Salários registrados</dt><dd>{salaries.length ? currency(salaries.reduce((sum, entry) => sum + entry.amount, 0)) : '—'}</dd></div>
          <div><dt>Resultado de apostas liquidadas</dt><dd>{settled.length ? signedCurrency(settled.reduce((sum, bet) => sum + netBet(bet), 0)) : '—'}</dd></div>
        </dl>
        <h3>Extrato pessoal</h3>
        {coach.finances[0]?.description === 'Saldo anterior' && <p className={view.note}>O saldo anterior foi preservado. O extrato detalha as movimentações registradas desde então.</p>}
        <DataTable caption="Extrato financeiro pessoal" rows={[...coach.finances].reverse()} getRowId={(row) => row.id} pageSize={8} columns={[
          { id: 'date', label: 'Período', render: (row) => `Temp. ${row.season} · Semana ${row.week}` },
          { id: 'description', label: 'Movimentação', render: (row) => row.description },
          { id: 'club', label: 'Clube de origem', render: (row) => row.teamId ? clubs.get(row.teamId)?.name ?? row.teamId : '—' },
          { id: 'amount', label: 'Valor', align: 'right', render: (row) => <span className={row.amount < 0 ? styles.loss : styles.accent}>{signedCurrency(row.amount)}</span> },
          { id: 'balance', label: 'Saldo', align: 'right', render: (row) => currency(row.balance) },
        ]} />
      </div>
    </details>

    <details className={view.section}>
      <summary><h2><Icon name="shield" size={19} />Integridade e disciplina</h2></summary>
      <CoachDiscipline career={career} clubs={clubs} />
    </details>

    <details className={view.section}>
      <summary><h2><Icon name="target" size={19} />Apostas fictícias</h2></summary>
      <div className={view.sectionContent}>
        <p className={view.notice}><Icon name="shield" size={17} />Apostar na sua competição é uma infração disciplinar. Os valores saem do saldo pessoal fictício e uma investigação pode levar à suspensão ou à demissão.</p>
        <h3>Abordagens disponíveis</h3>
        {fixture ? <form className={view.betForm} onSubmit={(event) => { event.preventDefault(); coachBet(fixture.match.id, selection, stake); }}>
          <div className={view.betInputs}>
            <label className={styles.filterLabel}>Partida<select value={fixture.match.id} onChange={(event) => setFixtureId(event.target.value)}>
              {opportunities.map((item) => <option key={item.match.id} value={item.match.id}>{item.label}</option>)}
            </select></label>
            <label className={styles.filterLabel}>Palpite<select value={selection} onChange={(event) => setSelection(event.target.value as CoachBet['selection'])}>
              {Object.entries(picks).map(([key, label]) => <option key={key} value={key}>{label} · {fixture.odds[key as CoachBet['selection']]}×</option>)}
            </select></label>
            <label className={styles.filterLabel}>Valor fictício (R$)<input type="number" min={100} max={Math.min(5000, coach.cash)} value={stake} required onChange={(event) => setStake(Number(event.target.value))} /></label>
          </div>
          {affiliated && <p className={view.note}>Apostar no jogo do próprio clube aumenta a evidência em uma investigação.</p>}
          {coach.cash < 100 && <p className={view.note}>Saldo abaixo do mínimo de R$ 100 para apostar.</p>}
          <div className={view.actions}>
            <button className={styles.secondaryButton} disabled={busy || coach.cash < 100}>Aceitar risco e apostar</button>
            <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => coachBet(fixture.match.id, 'declined')}>Recusar abordagem</button>
            <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => coachBet(fixture.match.id, 'reported')}>Denunciar abordagem</button>
          </div>
        </form> : <p className={view.note}>Nenhuma oportunidade disponível neste momento. {career.systems.board.status === 'dismissed'
          ? 'As abordagens exigem vínculo ativo.' : coachSuspended(career) ? 'As abordagens ficam indisponíveis durante a suspensão.' : ''}</p>}
        <h3>Histórico de apostas fictícias</h3>
        {coach.bets.length ? <DataTable caption="Histórico de apostas fictícias" rows={[...coach.bets].reverse()} getRowId={(row) => row.id} pageSize={8} columns={[
          { id: 'game', label: 'Partida', render: (row) => <span className={view.tableIdentity}><strong>{row.label}</strong><small>Temporada {coachBetSeason(row)}</small></span> },
          { id: 'competition', label: 'Campeonato', render: (row) => row.competition ?? (coachBetSeason(row) === career.season ? competitionByMatch.get(row.matchId) : undefined) ?? '—' },
          { id: 'pick', label: 'Palpite', render: (row) => picks[row.selection] },
          { id: 'stake', label: 'Apostado', align: 'right', render: (row) => currency(row.stake) },
          { id: 'odds', label: 'Cotação', align: 'right', render: (row) => `${row.odds.toLocaleString('pt-BR')}×` },
          { id: 'gross', label: 'Retorno bruto', align: 'right', render: (row) => row.status === 'pending' ? '—' : currency(row.status === 'won' ? coachBetPayout(row) : 0) },
          { id: 'net', label: 'Lucro / prejuízo', align: 'right', render: (row) => row.status === 'pending' ? '—' : <span className={row.status === 'won' ? styles.accent : styles.loss}>{signedCurrency(netBet(row))}</span> },
          { id: 'status', label: 'Resultado', render: (row) => results[row.status] },
          { id: 'discipline', label: 'Situação disciplinar', render: (row) => row.discovered ? <span className={styles.loss}>Infração comprovada</span> : 'Sem comprovação' },
        ]} /> : <p className={view.note}>Nenhuma aposta registrada.</p>}
      </div>
    </details>
  </div>;
}

function CoachDiscipline({ career, clubs }: { career: Career; clubs: Map<string, Team> }) {
  const coach = coachOf(career);
  const rating = coach.integrity >= 75 ? 'Imagem respeitada'
    : coach.integrity >= 50 ? 'Imagem estável'
      : coach.integrity >= 30 ? 'Imagem questionada'
        : coach.integrity >= minimumIntegrity ? 'Credibilidade comprometida' : 'Inelegível para contratação';
  const dismissals = coach.stints.filter((entry) => entry.exit === 'discipline');
  const history = [...coach.incidents, ...dismissals.flatMap((entry) => entry.endedWeek === undefined ? [] : [{
    week: entry.endedWeek, kind: 'dismissal' as const, text: `Vínculo encerrado com ${clubs.get(entry.teamId)?.name ?? entry.teamId}.`,
  }])].sort((a, b) => a.week - b.week).reverse();
  const legacy = dismissals.filter((entry) => entry.endedWeek === undefined).reverse();

  return <div className={view.sectionContent}>
    <div className={view.disciplineSummary}><strong>{coach.integrity}/100</strong><progress aria-label="Integridade pública" max={100} value={coach.integrity} /><span>{rating}</span></div>
    <p className={view.note}>No desemprego, a integridade abaixo de 15 recupera 2 pontos por semana até esse limite. O histórico é preservado.</p>
    <h3>Histórico disciplinar</h3>
    {history.length > 0 && <DataTable caption="Ocorrências disciplinares" rows={history.map((entry, id) => ({ ...entry, id }))} getRowId={(row) => String(row.id)} pageSize={8} columns={[
      { id: 'week', label: 'Semana', render: (row) => row.week },
      { id: 'kind', label: 'Ocorrência', render: (row) => <span className={view.incident} data-kind={row.kind}>{incidents[row.kind]}</span> },
      { id: 'text', label: 'Registro', render: (row) => row.text },
    ]} />}
    {legacy.length > 0 && <ul className={view.honors}>{legacy.map((entry, index) => <li key={`${entry.teamId}:${entry.season}:${index}`}>
      <Icon name="shield" size={17} /><div><strong>Demissão disciplinar · {clubs.get(entry.teamId)?.name ?? entry.teamId}</strong>
      <small>Temporada {entry.season} · Rodada {entry.ended}</small></div>
    </li>)}</ul>}
    {!history.length && !legacy.length && <p className={view.note}>Nenhuma ocorrência registrada.</p>}
  </div>;
}
