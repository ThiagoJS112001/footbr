import { useEffect, useId, useRef, useState } from 'react';
import type { Career } from '../../engine/career/career';
import { presetLabels, tiredStarterFitness, type LineupPreset } from '../../engine/career/preparation';
import { formations } from '../../engine/league';
import type { Lineup, Player, PlayerPosition, Tactic, Team } from '../../engine/models';
import { Icon } from '../components/Icon';
import { OpponentReport } from '../components/OpponentReport';
import { Panel } from '../components/Panel';
import { PreparationChecklist } from '../components/PreparationChecklist';
import { useGameStore } from '../store/gameStore';
import { formationLabel, markingLabels, positionLabels, positionNames, postureLabels } from '../utils';
import buttons from '../App.module.css';
import views from './ClubViews.module.css';
import styles from './Lineup.module.css';

const postureHelp: Record<Tactic['style'], string> = {
  defensive: 'Protege a defesa e reduz o volume ofensivo.',
  balanced: 'Equilibra a criação e a exposição da defesa.',
  attacking: 'Aumenta a criação de chances e a exposição da defesa.',
};

const markingHelp: Record<Tactic['markingIntensity'], string> = {
  low: 'Reduz o risco de cartões e enfraquece ligeiramente a defesa.',
  medium: 'Mantém a força defensiva e o risco de cartões nos valores padrão.',
  high: 'Reforça a defesa e eleva o risco de cartões.',
};

export function conditionTone(fitness: number | null) {
  if (fitness === null) return undefined;
  return fitness < 65 ? 'danger' : fitness <= 80 ? 'warning' : 'good';
}

const conditionLabels = { danger: 'Desgaste elevado', warning: 'Atenção', good: 'Condição adequada' };

function ConfirmOverwrite({ name, onCancel, onConfirm }: { name: string; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className={`${views.clubDialog} ${styles.confirmDialog}`} aria-labelledby={title} aria-describedby={description}
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <header className={views.clubDialogHeader}><h2 id={title}>Sobrescrever plano {name}?</h2></header>
    <p id={description}>Os titulares, reservas e ajustes táticos atuais substituirão as configurações salvas neste plano.</p>
    <div className={styles.confirmActions}>
      <button type="button" className={buttons.secondaryButton} autoFocus onClick={onCancel}>Cancelar</button>
      <button type="button" className={buttons.primaryButton} onClick={onConfirm}>Confirmar sobrescrita</button>
    </div>
  </dialog>;
}

export function TacticsPreparation({ career, team, lineup, tactic, starters, fitness, showLineup }: {
  career: Career;
  team: Team;
  lineup: Lineup | null;
  tactic: Tactic;
  starters: { player: Player; position: PlayerPosition }[];
  fitness: number | null;
  showLineup: () => void;
}) {
  const updateTactic = useGameStore((state) => state.updateTactic);
  const savePreset = useGameStore((state) => state.savePreset);
  const loadPreset = useGameStore((state) => state.loadPreset);
  const [overwrite, setOverwrite] = useState<LineupPreset | null>(null);
  const fields = useId();
  const clubPlans = career.systems.savedLineups.filter((plan) => plan.teamId === team.id);
  const tired = starters.filter(({ player }) => player.fitness < tiredStarterFitness).sort((a, b) => a.player.fitness - b.player.fitness);
  const tone = conditionTone(fitness);

  return <div className={styles.tacticsGrid}>
    <Panel title="Estratégia da equipe" icon="target" className={styles.preparationPanel}>
      <div className={styles.strategyFields}>
        <div>
          <label htmlFor={`${fields}-formation`}>Formação</label>
          <select id={`${fields}-formation`} value={tactic.formation} aria-describedby={`${fields}-formation-help`}
            onChange={(event) => updateTactic({ formation: event.target.value as Tactic['formation'] })}>
            {formations.map((formation) => <option key={formation} value={formation}>{formationLabel(formation)}</option>)}
          </select>
          <small id={`${fields}-formation-help`}>Distribui as posições dos titulares no campo.</small>
        </div>
        <div>
          <label htmlFor={`${fields}-posture`}>Postura</label>
          <select id={`${fields}-posture`} value={tactic.style} aria-describedby={`${fields}-posture-help`}
            onChange={(event) => updateTactic({ style: event.target.value as Tactic['style'] })}>
            {Object.entries(postureLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <small id={`${fields}-posture-help`}>{postureHelp[tactic.style]}</small>
        </div>
        <div>
          <label htmlFor={`${fields}-marking`}>Marcação</label>
          <select id={`${fields}-marking`} value={tactic.markingIntensity} aria-describedby={`${fields}-marking-help`}
            onChange={(event) => updateTactic({ markingIntensity: event.target.value as Tactic['markingIntensity'] })}>
            {Object.entries(markingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <small id={`${fields}-marking-help`}>{markingHelp[tactic.markingIntensity]}</small>
        </div>
      </div>
    </Panel>

    <Panel title="Planos táticos salvos" icon="save" className={styles.preparationPanel}>
      <div className={styles.plans}>
        {(Object.keys(presetLabels) as LineupPreset[]).map((name) => {
          const label = presetLabels[name];
          const plan = clubPlans.find((item) => item.name === name);
          const savedTactic = plan?.lineup.tactic;
          return <article key={name} className={styles.plan}>
            <div>
              <div className={styles.planHeader}><h3>{label}</h3><span className={styles.planState} data-saved={!!plan}>{plan ? 'Salvo' : 'Vazio'}</span></div>
              {savedTactic && <p>{formationLabel(savedTactic.formation)} · {postureLabels[savedTactic.style]} · {markingLabels[savedTactic.markingIntensity]}</p>}
            </div>
            <div className={styles.planActions}>
              {plan && <button type="button" className={buttons.secondaryButton} aria-label={`Usar ${label}`} onClick={() => loadPreset(name)}>Usar</button>}
              <button type="button" className={buttons.textButton} disabled={!lineup} aria-label={`${plan ? 'Sobrescrever' : 'Salvar'} ${label}`}
                onClick={() => plan ? setOverwrite(name) : savePreset(name)}>{plan ? 'Sobrescrever' : 'Salvar'}</button>
            </div>
          </article>;
        })}
      </div>
    </Panel>

    <Panel title="Condição dos titulares" icon="condition" className={styles.preparationPanel}>
      <div className={styles.conditionBody}>
        {fitness === null || !tone ? <p>Defina os titulares para consultar a condição do time.</p> : <div className={styles.conditionSummary}>
          <strong className={styles.conditionValue} data-tone={tone}>{fitness}%</strong>
          <div><strong>{conditionLabels[tone]}</strong><p>{tired.length} {tired.length === 1 ? 'titular abaixo' : 'titulares abaixo'} de {tiredStarterFitness}%</p></div>
          {tired.length > 0 && <button type="button" className={buttons.textButton} onClick={showLineup}>Revisar escalação<Icon name="next" size={15} /></button>}
        </div>}
        {tired.length > 0 && <details className={`${styles.disclosure} ${styles.tiredPlayers}`}>
          <summary><span>Ver jogadores cansados</span><Icon name="chevron" size={16} className={styles.chevron} /></summary>
          <ul>{tired.map(({ player, position }) => <li key={player.id}>
            <strong>{player.name}</strong><abbr title={positionNames[position]}>{positionLabels[position]}</abbr>
            <div className={styles.fitnessLevel} data-tone={conditionTone(player.fitness)}>
              <progress max={100} value={player.fitness} aria-label={`Condição física de ${player.name}`} />
              <span>{Math.floor(player.fitness)}%</span>
            </div>
          </li>)}</ul>
        </details>}
        {lineup && <PreparationChecklist team={team} lineup={lineup} career={career} />}
      </div>
    </Panel>

    <OpponentReport career={career} />

    {overwrite && <ConfirmOverwrite name={presetLabels[overwrite]} onCancel={() => setOverwrite(null)} onConfirm={() => {
      savePreset(overwrite);
      setOverwrite(null);
    }} />}
  </div>;
}
