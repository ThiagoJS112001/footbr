import { useId, useState, type DragEvent, type HTMLAttributes, type KeyboardEvent } from 'react';
import type { Player, Tactic, Team } from '../../engine/models';
import { autoPickLineup, formations, formationSlots } from '../../engine/league';
import { lineupSlotIds, maxReserves } from '../../engine/league/lineup';
import { nextManagedMatch, seasonComplete } from '../../engine/career/progression';
import { needsSeasonSponsor, seasonSponsorMessage } from '../../engine/career/sponsors';
import { competitionTeams } from '../../engine/career/cup';
import { careerOf, useGameStore } from '../store/gameStore';
import { ClubBadge } from '../components/ClubBadge';
import { Level } from '../components/ClubMetrics';
import { DataTable } from '../components/DataTable';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { Panel } from '../components/Panel';
import { TacticalPitch } from '../components/TacticalPitch';
import { PlayerStatus } from '../components/PlayerStatus';
import { redCardFine } from '../../engine/career/discipline';
import { averageEffectiveOverall, currency, formationLabel, markingLabels, positionLabels, positionOrder, postureLabels } from '../utils';
import { conditionTone, TacticsPreparation } from './TacticsPreparation';
import styles from '../App.module.css';
import views from './ClubViews.module.css';
import preparation from './Lineup.module.css';

const comparePlayers = (a: Player, b: Player) =>
  positionOrder(a.primaryPosition) - positionOrder(b.primaryPosition)
  || b.overall - a.overall || a.name.localeCompare(b.name, 'pt-BR');

const tabs = [
  { id: 'lineup', label: 'Escalação', icon: 'lineup' },
  { id: 'tactics', label: 'Tática e Instruções', icon: 'target' },
] as const;
type PreparationTab = typeof tabs[number]['id'];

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

function TeamStrategy({ tactic }: { tactic: Tactic }) {
  const fields = useId();
  const updateTactic = useGameStore((state) => state.updateTactic);

  return <Panel title="Estratégia da equipe" icon="target" className={preparation.preparationPanel}>
    <div className={preparation.strategyFields}>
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
  </Panel>;
}

export function LineupScreen({ team }: { team: Team }) {
  const state = useGameStore();
  const { lineup: saved, pickPlayer, toggleReserve, autoLineup, kickOff, league, systems } = state;
  const [tab, setTab] = useState<PreparationTab>('lineup');
  const tabGroup = useId();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const focusTab = (next: PreparationTab) => {
    setTab(next);
    document.getElementById(`${tabGroup}-${next}`)?.focus();
  };
  const handleTabKey = (event: KeyboardEvent, current: PreparationTab) => {
    const target = event.key === 'Home' ? 'lineup' : event.key === 'End' ? 'tactics'
      : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? (current === 'lineup' ? 'tactics' : 'lineup') : null;
    if (!target) return;
    event.preventDefault();
    focusTab(target);
  };
  const career = careerOf(state);
  const complete = seasonComplete(career);
  const needsSponsor = needsSeasonSponsor(career);
  const { cup, round } = nextManagedMatch(career);
  const fixture = round?.matches.find((match) => match.status !== 'finished' && (match.homeTeamId === team.id || match.awayTeamId === team.id));
  const clubs = competitionTeams(career);
  const home = clubs.find((club) => club.id === fixture?.homeTeamId);
  const away = clubs.find((club) => club.id === fixture?.awayTeamId);
  let lineup = saved;
  let unavailable = '';
  try { lineup ??= autoPickLineup(team, undefined, true); } catch (error) { unavailable = (error as Error).message; }
  const tactic = lineup?.tactic ?? team.defaultTactic;
  const slots = formationSlots(tactic.formation);
  const playersById = new Map(team.squad.map((player) => [player.id, player]));
  const starterIds = lineup ? lineupSlotIds(lineup, team.squad) : [];
  const starters = slots.map((_, index) => playersById.get(starterIds[index] ?? ''));
  const reserves = (lineup?.substituteIds ?? []).flatMap((id) => playersById.get(id) ?? []);
  const unavailablePlayers = [...starters, ...reserves].filter((p): p is Player => !!p && !!(p.injury || p.discipline.suspendedMatches));
  const unselected = team.squad.filter((p) => !lineup?.starterIds.includes(p.id) && !lineup?.substituteIds.includes(p.id));
  const positionedStarters = starters.flatMap((player, index) => player ? [{ player, position: slots[index] }] : []);
  const average = (attribute: 'overall' | 'fitness' | 'morale') => positionedStarters.length
    ? Math.round(positionedStarters.reduce((total, { player }) => total + player[attribute], 0) / positionedStarters.length) : null;
  const fitness = average('fitness');
  const morale = average('morale');
  const indicators = [
    { label: 'Força média em campo', value: averageEffectiveOverall(starters, slots), help: 'Média da força dos titulares ajustada pela compatibilidade com a posição que ocupam.' },
    { label: 'Força média original', value: average('overall'), help: 'Média dos atributos gerais dos titulares em suas posições naturais.' },
    { label: 'Condição média', value: fitness, help: 'Média da condição física dos titulares.', percent: true, tone: conditionTone(fitness) },
    { label: 'Moral', value: morale, help: 'Média da moral dos titulares.', percent: true },
  ];

  const dragged = playersById.get(draggedId ?? '');
  const draggedSlot = starterIds.indexOf(draggedId ?? '');
  const fromBench = !!lineup?.substituteIds.includes(draggedId ?? '');
  const benchFull = reserves.length >= maxReserves;
  const available = (player: Player | undefined) => !!player && !player.injury && !player.discipline.suspendedMatches;

  const dragSource = (player?: Player): HTMLAttributes<HTMLElement> => {
    if (!lineup || !player) return {};
    const assigned = lineup.starterIds.includes(player.id) || lineup.substituteIds.includes(player.id);
    if (!assigned && (player.injury || player.discipline.suspendedMatches)) return {};
    return {
      draggable: true,
      onDragStart: (event) => {
        event.dataTransfer.setData('text/plain', player.id);
        event.dataTransfer.effectAllowed = 'move';
        setDraggedId(player.id);
      },
      onDragEnd: () => setDraggedId(null),
    };
  };

  const dropTarget = (canDrop: boolean, move: () => void): HTMLAttributes<HTMLElement> => {
    if (!dragged || !canDrop) return {};
    return {
      onDragOver: (event) => {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        if (event.dataTransfer.getData('text/plain') === dragged.id) move();
        setDraggedId(null);
      },
    };
  };

  const canDropStarter = (index: number) => index !== draggedSlot && available(dragged)
    && (draggedSlot < 0 || available(starters[index]));
  const starterDrop = (index: number) => {
    const canDrop = canDropStarter(index);
    return {
      ...dropTarget(canDrop, () => pickPlayer(index, dragged!.id)),
      className: canDrop ? views.dropSlot : undefined,
    };
  };

  const renderGroup = (name: 'Reservas' | 'Não relacionados') => {
    const bench = name === 'Reservas';
    const moveToGroup = !!dragged && draggedSlot < 0 && fromBench !== bench;
    const rows = [...(bench ? reserves : unselected)].sort(comparePlayers);
    return <Panel title={`${name} (${rows.length}${bench ? `/${maxReserves}` : ''})`} icon={bench ? 'shirt' : 'squad'}
      action={<span className={views.groupDetail}>{bench ? 'Vão para a partida' : 'Fora da partida'}</span>}
      className={`${views.rosterGroup} ${moveToGroup ? views.dropGroup : ''}`}
      {...dropTarget(moveToGroup && (!bench || !benchFull), () => toggleReserve(dragged!.id))}>
      <DataTable caption={name} rows={rows} getRowId={(p) => p.id} getRowProps={(player) => ({
        ...dragSource(player),
        ...dropTarget(draggedSlot >= 0 && available(player), () => pickPlayer(draggedSlot, player.id)),
        ...dropTarget(bench && moveToGroup, () => toggleReserve(dragged!.id, player.id)),
        ...dropTarget(!bench && moveToGroup && !player.injury && !player.discipline.suspendedMatches, () => toggleReserve(player.id, dragged!.id)),
        className: draggedSlot >= 0 && available(player) ? views.dropSlot : undefined,
      })} columns={[
        { id: 'name', label: 'Jogador', render: (p) => <span className={views.inline}><Icon name="shirt" size={22} className={views.rosterShirt} />{p.name}<PlayerStatus player={p} /></span> },
        { id: 'position', label: 'Posição', render: (p) => <span className={styles.positionTag}>{positionLabels[p.primaryPosition]}</span> },
        { id: 'overall', label: 'Força', render: (p) => <span className={styles.rating}>{p.overall}</span> },
        { id: 'fitness', label: 'Condição', render: (p) => {
          const fine = redCardFine(p, team.id);
          if (!p.injury && !p.discipline.suspendedMatches) return <Level value={p.fitness} />;
          return <span className={views.inline}>
            {p.injury ? 'Lesionado' : 'Suspenso'}
            {bench && <button className={styles.textButton} onClick={() => toggleReserve(p.id)}>Retirar</button>}
            {fine > 0 && <button className={styles.textButton} onClick={() => state.fine(p.id)}>Multar · {currency(fine)}</button>}
          </span>;
        } },
      ]} />
    </Panel>;
  };

  return <>
    <PageHeader eyebrow="ESCALAÇÃO E TÁTICA" title="Escalação e tática" description="Defina o time, a formação e a estratégia para a próxima partida.">
      {home && away && <div className={views.fixture}>
        <ClubBadge name={home.name} image={home.identity?.facts.image} /><strong>{home.name}</strong><span>×</span>
        <ClubBadge name={away.name} image={away.identity?.facts.image} /><strong>{away.name}</strong>
        <span className={styles.pill}><Icon name="cup" size={16} />{cup ? `${cup.cup.name} · ${cup.round.name}` : `${league?.name} · Rodada ${round?.round}`}</span>
      </div>}
    </PageHeader>
    <div className={preparation.tabs} role="tablist" aria-label="Preparação da partida">
      {tabs.map(({ id, label, icon }) => <button key={id} id={`${tabGroup}-${id}`} type="button" role="tab" aria-selected={tab === id}
        aria-controls={`${tabGroup}-${id}-panel`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)} onKeyDown={(event) => handleTabKey(event, id)}>
        <Icon name={icon} size={17} />{label}
      </button>)}
    </div>
    {needsSponsor && <div className={styles.notice}>{seasonSponsorMessage} <button className={styles.textButton} onClick={() => state.navigate('finances')}>Comparar patrocinadores</button></div>}
    {unavailable && <p className={styles.error}>{unavailable} Contrate jogadores ou acompanhe a rodada com W.O.</p>}
    {unavailablePlayers.length > 0 && <p className={styles.error} role="alert">Revise a escalação. {unavailablePlayers.map((p) => p.name).join(', ')} {unavailablePlayers.length === 1 ? 'está indisponível' : 'estão indisponíveis'} para a partida.</p>}
    <div className={`${styles.panel} ${preparation.lineupSummary}`}>
      <dl className={preparation.indicators} aria-label="Indicadores dos titulares">
        {indicators.map(({ label, value, help, tone, percent }) => <div key={label} title={help} data-tone={tone}>
          <dt>{label}</dt><dd>{value === null ? '—' : `${value}${percent ? '%' : ''}`}</dd>
          {percent && value !== null && <dd><progress max={100} value={value} aria-label={label} /></dd>}
        </div>)}
      </dl>
      <div className={preparation.lineupActions}>
        <button className={styles.secondaryButton} onClick={autoLineup}>Escalar automaticamente</button>
        <button className={styles.primaryButton} disabled={complete || needsSponsor || unavailablePlayers.length > 0 || !!state.live || state.isAdvancing || systems.board.status === 'dismissed'} onClick={kickOff}>
          <Icon name="match" size={17} />{complete ? 'Temporada concluída' : lineup ? 'Jogar partida' : 'Acompanhar rodada com W.O.'}
        </button>
      </div>
    </div>
    <div id={`${tabGroup}-lineup-panel`} role="tabpanel" aria-labelledby={`${tabGroup}-lineup`} hidden={tab !== 'lineup'}>
      {tab === 'lineup' && <div className={`${views.split} ${views.lineup}`}>
        <div className={views.stack}>
          <TeamStrategy tactic={tactic} />
          <Panel title="Titulares" icon="lineup" className={`${views.surface} ${views.pitchPanel}`}
            action={<span className={styles.pill}>{formationLabel(tactic.formation)}</span>}>
            <div className={views.pitch}>
              <TacticalPitch formation={tactic.formation} players={starters} variant="lineup"
                previewPlayer={(index) => canDropStarter(index) ? dragged : undefined} getSlotProps={(index) => ({
                  ...dragSource(starters[index]),
                  ...starterDrop(index),
                })} />
            </div>
          </Panel>
        </div>
        <section className={`${styles.panel} ${views.surface} ${views.lineupTable} ${views.dense}`}>
          <p className={views.lineupHint}>{benchFull ? 'Banco cheio. Arraste um não relacionado sobre um reserva para trocar.' : 'Arraste jogadores sobre outro jogador para trocar ou sobre o cabeçalho da lista para mover.'}</p>
          {renderGroup('Reservas')}
          {renderGroup('Não relacionados')}
        </section>
      </div>}
    </div>
    <div id={`${tabGroup}-tactics-panel`} role="tabpanel" aria-labelledby={`${tabGroup}-tactics`} hidden={tab !== 'tactics'}>
      {tab === 'tactics' && <TacticsPreparation career={career} team={team} lineup={lineup}
        starters={positionedStarters} fitness={fitness} showLineup={() => focusTab('lineup')} />}
    </div>
  </>;
}
