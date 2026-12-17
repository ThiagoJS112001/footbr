import { useId, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Pencil } from 'lucide-react';
import type { Career } from '../../engine/career/career';
import { careerWeek, coachOf, coachSuspended, jobRequirements, minimumIntegrity, offeredSalary, openCoachVacancies } from '../../engine/career/coach';
import { availableJobs, createBoard } from '../../engine/career/board';
import { countryOf } from '../../engine/career/leagueCatalog';
import type { CoachStint } from '../../engine/career/types';
import { worldLeagues, worldTeams } from '../../engine/career/world';
import type { Team } from '../../engine/models';
import { ClubBadge } from '../components/ClubBadge';
import { DataTable } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { Panel, StatCard } from '../components/Panel';
import { PageHeader } from '../components/PageHeader';
import { careerOf, useGameStore } from '../store/gameStore';
import { currency } from '../utils';
import { CoachLife } from './CoachLife';
import styles from '../App.module.css';
import view from './Coach.module.css';
import views from './ClubViews.module.css';

const tabs = ['Minha Trajetória', 'Mercado de Técnicos', 'Vida do Treinador'] as const;
const exits = { performance: 'Demissão por desempenho', discipline: 'Demissão disciplinar', transfer: 'Mudança de clube' };
const movements = { promotion: 'Acesso', relegation: 'Rebaixamento',
  'national-qualification': 'Vaga na Série D', 'national-seat-lost': 'Fora das divisões nacionais' };

export function CoachScreen() {
  const state = useGameStore();
  const career = careerOf(state);
  const coach = coachOf(career);
  const employed = career.systems.board.status === 'active';
  const suspended = coachSuspended(career);
  const [tab, setTab] = useState(employed ? 0 : 1);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(coach.name);
  const tabId = useId();
  const clubs = new Map(worldTeams(career).map((team) => [team.id, team]));
  const current = clubs.get(career.selectedTeamId!);
  const totals = coach.stints.reduce((sum, entry) => ({
    games: sum.games + entry.games, wins: sum.wins + entry.wins, draws: sum.draws + entry.draws, losses: sum.losses + entry.losses,
    titles: sum.titles + entry.titles.length, promotions: sum.promotions + Number(entry.movement === 'promotion'),
    relegations: sum.relegations + Number(entry.movement === 'relegation'),
  }), { games: 0, wins: 0, draws: 0, losses: 0, titles: 0, promotions: 0, relegations: 0 });
  const percentage = totals.games ? Math.round((totals.wins * 3 + totals.draws) / (totals.games * 3) * 100) : 0;
  const seasons = new Set(coach.stints.map((entry) => entry.season)).size;
  const weeksLeft = coach.suspendedUntil - careerWeek(career);

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setTab(next);
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  }

  return <div className={view.page}>
    <PageHeader eyebrow="TRAJETÓRIA PROFISSIONAL" title="Minha Carreira"
      description={`Treinador de futebol · ${employed ? current?.name : 'Desempregado'} · Temporada ${career.season}`}>
      <div className={view.headerActions}>
        <div className={view.identity}>
          {employed && current ? <ClubBadge name={current.name} image={current.identity?.facts.image} />
            : <span className={view.profileIcon}><Icon name="coach" /></span>}
          <div>
            {editing ? <form className={view.nameForm} onSubmit={(event) => {
              event.preventDefault();
              state.renameCoach(draftName);
              if (!useGameStore.getState().error) setEditing(false);
            }}>
              <input autoFocus aria-label="Nome do treinador" required maxLength={60} value={draftName} onChange={(event) => setDraftName(event.target.value)} />
              <button className={styles.primaryButton}>Salvar nome</button>
              <button type="button" className={styles.secondaryButton} onClick={() => setEditing(false)}>Cancelar</button>
            </form> : <div className={view.name}>
              <h2>{coach.name}</h2>
              <button type="button" className={view.edit} aria-label="Editar nome do treinador" title="Editar nome do treinador"
                onClick={() => { setDraftName(coach.name); setEditing(true); }}><Pencil size={15} aria-hidden="true" /></button>
            </div>}
          </div>
        </div>
        {(!employed || suspended) && <button className={styles.primaryButton} disabled={!!state.live || state.isAdvancing} onClick={state.coachWeek}>Avançar uma semana</button>}
      </div>
    </PageHeader>

    <div className={`${styles.metricGrid} ${view.metrics}`}>
      <StatCard label="Reputação profissional" value={`${coach.reputation}/100`} detail={<progress aria-label="Reputação profissional" max={100} value={coach.reputation} />} />
      <StatCard label="Integridade" value={`${coach.integrity}/100`} detail={<progress className={coach.integrity < 30 ? view.riskProgress : undefined} aria-label="Integridade" max={100} value={coach.integrity} />} />
      <StatCard label="Temporadas disputadas" value={seasons} />
      <StatCard label="Títulos conquistados" value={totals.titles} />
      <StatCard label="Aproveitamento" value={`${percentage}%`} />
      <StatCard label="Saldo pessoal" value={currency(coach.cash)} />
    </div>
    {(coach.integrity < minimumIntegrity || suspended) && <div className={view.status} role="status">
      <Icon name="shield" size={18} />
      <div>
        {coach.integrity < minimumIntegrity && <p>Temporariamente inelegível para contratação. {employed ? 'O mercado exige integridade de pelo menos 15.' : 'No desemprego, a integridade recupera 2 pontos por semana até 15.'}</p>}
        {suspended && <p>Suspensão disciplinar · {weeksLeft} {weeksLeft === 1 ? 'semana restante' : 'semanas restantes'}.</p>}
      </div>
    </div>}
    <div className={`${views.tabs} ${view.tabs}`} role="tablist" aria-label="Seções da Minha Carreira">
      {tabs.map((label, index) => <button type="button" key={label} id={`${tabId}-tab-${index}`} role="tab" className={tab === index ? styles.primaryButton : styles.secondaryButton} aria-selected={tab === index}
        aria-controls={`${tabId}-section-${index}`} tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)}
        onKeyDown={(event) => moveTab(event, index)}>{label}</button>)}
    </div>
    {tabs.map((label, index) => <div key={label} role="tabpanel" id={`${tabId}-section-${index}`} aria-labelledby={`${tabId}-tab-${index}`}
      hidden={tab !== index} tabIndex={tab === index ? 0 : -1}>
      {tab === index && (index === 0 ? <CoachTrajectory career={career} clubs={clubs} stints={coach.stints}
        facts={[
          ['Partidas', totals.games], ['Vitórias', totals.wins], ['Empates', totals.draws], ['Derrotas', totals.losses],
          ['Aproveitamento', `${percentage}%`], ['Clubes comandados', new Set(coach.stints.map((entry) => entry.teamId)).size],
          ['Temporadas', seasons], ['Títulos', totals.titles], ['Acessos', totals.promotions], ['Rebaixamentos', totals.relegations],
        ]} /> : index === 1 ? <CoachMarket career={career} current={current} /> : <CoachLife career={career} clubs={clubs} />)}
    </div>)}
  </div>;
}

function CoachTrajectory({ career, clubs, stints, facts }: {
  career: Career; clubs: Map<string, Team>; stints: CoachStint[]; facts: [string, string | number][];
}) {
  const history = new Map(career.systems.clubHistory.map((row) => [`${row.season}:${row.teamId}`, row]));
  const bySeason = new Map<number, CoachStint[]>();
  for (const entry of [...stints].reverse()) {
    const season = bySeason.get(entry.season) ?? [];
    season.push(entry);
    bySeason.set(entry.season, season);
  }
  const honors = (career.systems.competitionAwards ?? []).filter((edition) => edition.coach?.user).slice().reverse();

  return <div className={view.stack}>
    <Panel title="Resumo da carreira" icon="trend">
      <dl className={`${view.facts} ${view.summaryFacts}`}>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </Panel>
    <div className={view.trajectory}>
      <Panel title="Linha do tempo profissional" icon="history">
        {bySeason.size === 0 && <p className={view.note}>Sua história está apenas começando. Suas passagens aparecerão aqui.</p>}
        {[...bySeason].map(([season, entries], index) => <details className={view.season} key={season} open={index === 0}>
          <summary><strong>Temporada {season}</strong><span>{entries.length} {entries.length === 1 ? 'passagem' : 'passagens'}</span></summary>
          <ol className={view.timeline}>
            {entries.map((entry, i) => {
              const club = clubs.get(entry.teamId);
              const archived = history.get(`${entry.season}:${entry.teamId}`);
              const name = archived?.teamName ?? club?.name ?? entry.teamId;
              const division = entry.division ?? archived?.division ?? (entry.season === career.season ? club?.division : undefined);
              const joined = career.systems.jobs.some((job) => job.season === entry.season && job.toId === entry.teamId && job.round === entry.started);
              return <li key={`${entry.teamId}:${entry.started}:${i}`}>
                <div className={view.identity}><ClubBadge name={name} image={club?.identity?.facts.image} /><div>
                  <h3>{name}</h3>
                  <p className={view.subtitle}>{countryOf(club?.countryId).name}{division ? ` · Divisão ${division}` : ''} · {joined ? 'Contratação · ' : ''}{entry.ended === undefined ? `Desde a rodada ${entry.started}` : `Rod. ${entry.started}–${entry.ended}`}</p>
                </div></div>
                <p className={view.record}>{entry.games} J · {entry.wins} V · {entry.draws} E · {entry.losses} D</p>
                {entry.contract && <p className={view.subtitle}>{currency(entry.contract.weeklySalary)} por semana</p>}
                <div className={view.tags}>
                  {entry.titles.map((title, titleIndex) => <span key={`${title}:${titleIndex}`} className={view.honorTag}><Icon name="cup" size={13} />{title}</span>)}
                  {entry.movement && <span>{movements[entry.movement]}</span>}
                  {entry.exit && <span>{exits[entry.exit]}</span>}
                  {entry.ended === undefined && <span className={view.honorTag}>Passagem atual</span>}
                  {entry.ended !== undefined && !entry.exit && !entry.movement && <span>Fim da temporada</span>}
                </div>
              </li>;
            })}
          </ol>
        </details>)}
      </Panel>
      <Panel title="Premiações do treinador" icon="cup">
        {honors.length ? <ul className={view.honors}>{honors.map((edition) =>
          <li key={`${edition.season}:${edition.id}`}><Icon name="cup" size={19} /><div><strong>Melhor Técnico · {edition.name}</strong>
            <small>Temporada {edition.season} · {edition.coach?.teamName}</small></div></li>)}</ul>
          : <p className={view.note}>Seus prêmios de Melhor Técnico aparecerão aqui.</p>}
      </Panel>
    </div>
  </div>;
}
function CoachMarket({ career, current }: { career: Career; current?: Team }) {
  const { acceptJob, live, isAdvancing } = useGameStore();
  const coach = coachOf(career);
  const employed = career.systems.board.status === 'active';
  const suspended = coachSuspended(career);
  const jobs = availableJobs(career);
  const vacancies = openCoachVacancies(career).filter(({ team }) => !jobs.some((job) => job.id === team.id));
  const [negotiating, setNegotiating] = useState('');
  const [salary, setSalary] = useState(0);
  const lastExit = [...coach.stints].reverse().find((entry) => entry.exit)?.exit;
  const busy = !!live || isAdvancing;
  const leagues = worldLeagues(career);

  return <div className={view.stack}>
    <Panel title="Vínculo profissional" icon="board">
      {employed && current ? <div className={view.employment}>
        <div className={view.identity}><ClubBadge name={current.name} image={current.identity?.facts.image} />
          <div><h3>{current.name}</h3><p className={view.subtitle}>Vínculo ativo{suspended ? ' · Suspensão disciplinar' : ''}</p></div></div>
        <dl className={view.facts}>
          <div><dt>Salário semanal</dt><dd>{currency(coach.salary)}</dd></div>
          <div><dt>Reputação do clube</dt><dd>{current.reputation}/100</dd></div>
          <div><dt>Confiança da diretoria</dt><dd>{career.systems.board.confidence}/100</dd></div>
        </dl>
      </div> : <div className={view.employment}>
        <div><h3>Desempregado</h3>{lastExit && <p className={view.subtitle}>{exits[lastExit]}</p>}</div>
        <dl className={view.facts}>
          <div><dt>Reputação profissional</dt><dd>{coach.reputation}/100</dd></div>
          <div><dt>Integridade</dt><dd>{coach.integrity}/100</dd></div>
        </dl>
      </div>}
    </Panel>
    <Panel title="Propostas recebidas" icon="market">
      {jobs.length ? <div className={view.offers}>{jobs.map((team) => {
        const league = leagues.find((item) => item.teams.some((club) => club.id === team.id))!;
        const row = league.standings.find((item) => item.teamId === team.id)!;
        const requirements = jobRequirements(team);
        const base = offeredSalary(team);
        return <article key={team.id} className={view.offer}>
          <div className={view.identity}><ClubBadge name={team.name} image={team.identity?.facts.image} />
            <div><h3>{team.name}</h3><p className={view.subtitle}>{countryOf(team.countryId).name} · Divisão {team.division}</p></div></div>
          <strong className={view.offerPay}>{currency(base)} <small>por semana</small></strong>
          <dl className={view.offerFacts}>
            <div><dt>Posição atual</dt><dd>{row.position}º lugar</dd></div>
            <div><dt>Meta da diretoria</dt><dd>Até {createBoard(team, league).targetPosition}º</dd></div>
            <div><dt>Reputação de referência</dt><dd>{requirements.reputation}</dd></div>
            <div><dt>Integridade de referência</dt><dd>{requirements.integrity}</dd></div>
          </dl>
          <details className={view.offerDetails}><summary>Detalhes da proposta</summary>
            <p>{league.name} · {row.played} {row.played === 1 ? 'jogo' : 'jogos'} · {row.points} {row.points === 1 ? 'ponto' : 'pontos'}</p>
          </details>
          <div className={view.actions}>
            <button className={styles.primaryButton} aria-label={`Assumir ${team.name}`} disabled={busy} onClick={() => acceptJob(team.id)}>Aceitar proposta</button>
            {negotiating !== team.id && <button className={styles.secondaryButton} disabled={busy} onClick={() => {
              setNegotiating(team.id); setSalary(base);
            }}>Negociar salário</button>}
          </div>
          {negotiating === team.id && <form className={view.counter} onSubmit={(event) => { event.preventDefault(); acceptJob(team.id, salary); }}>
            <label className={styles.filterLabel}>Salário semanal (R$)<input required type="number" min={base} value={salary} onChange={(event) => setSalary(Number(event.target.value))} /></label>
            <div className={view.actions}><button className={styles.secondaryButton} disabled={busy}>Enviar contraproposta</button>
              <button className={styles.textButton} type="button" onClick={() => setNegotiating('')}>Cancelar</button></div>
          </form>}
        </article>;
      })}</div> : <p className={view.note}>{coach.integrity < minimumIntegrity ? 'As propostas voltam a ficar disponíveis a partir de 15 de integridade.' : suspended ? 'As propostas voltam após o cumprimento da suspensão.' : 'Nenhuma proposta recebida nesta semana.'}</p>}
      {vacancies.length > 0 && <details className={view.vacancies}><summary>Outras vagas · {vacancies.length}</summary>
        <p className={view.note}>Vagas para consulta, sem proposta formal.</p>
        <DataTable caption="Outras vagas" rows={vacancies} getRowId={({ team }) => team.id} pageSize={8} columns={[
          { id: 'team', label: 'Clube', render: ({ team }) => team.name },
          { id: 'standing', label: 'Situação', render: ({ team, position }) => `${countryOf(team.countryId).name} · Divisão ${team.division} · ${position}º lugar` },
          { id: 'criteria', label: 'Reputação / integridade de referência', render: ({ team }) => {
            const criteria = jobRequirements(team);
            return `${criteria.reputation} / ${criteria.integrity}`;
          } },
        ]} />
      </details>}
    </Panel>
  </div>;
}
