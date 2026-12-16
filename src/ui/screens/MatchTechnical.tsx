import { useState, type HTMLAttributes } from 'react';
import type { Player, Team } from '../../engine/models';
import type { Formation, MarkingIntensity, PlayingStyle } from '../../engine/models/Tactic';
import { formationSlots, formations } from '../../engine/league/lineup';
import { positionFit } from '../../engine/models/positionCompatibility';
import { playerTrait, traitInfo } from '../../engine/models/personality';
import { liveMatchStatistics, type MatchSession } from '../../engine/simulation/simulateMatch';
import { useGameStore } from '../store/gameStore';
import { DataTable } from '../components/DataTable';
import { Panel } from '../components/Panel';
import { Icon } from '../components/Icon';
import { Level } from '../components/ClubMetrics';
import { TacticalPitch } from '../components/TacticalPitch';
import { fitDetail, formationLabel, markingLabels, positionLabels, postureLabels } from '../utils';
import styles from '../App.module.css';
import css from './Match.module.css';

export function MatchTechnical({ session, team, heading }: { session: MatchSession; team: Team; heading: string }) {
  const { changeStyle, changeMarking, changeFormation, moveOnPitch, substitute } = useGameStore();
  const home = session.home.team;
  const away = session.away.team;
  const side = home.id === team.id ? session.home : session.away;
  const stats = liveMatchStatistics(session);
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [selectedOnPitch, setSelectedOnPitch] = useState<string | null>(null);

  const outgoing = side.active.find((p) => p.id === outId);
  const reserves = side.bench;
  const canSubstitute = side.substitutions < session.config.maxSubstitutions;
  const draggedReserve = canSubstitute ? reserves.find((p) => p.id === draggedId) : undefined;
  const formation = side.team.lineup.tactic.formation;
  const slots = formationSlots(formation);
  const playersOnPitch = side.slotIds.map((id) => {
    const player = side.active.find((p) => p.id === id);
    return player ? { ...player, primaryPosition: side.naturalPositions[player.id] } : undefined;
  });
  const draggedStarter = playersOnPitch.find((player) => player?.id === draggedId);
  const selectedSlot = playersOnPitch.findIndex((player) => !!player && player.id === selectedOnPitch);
  const replacePlayer = (outgoingId: string, incomingId: string) => {
    substitute(outgoingId, incomingId);
    setOutId('');
    setInId('');
  };
  const selectSlot = (index: number) => {
    if (selectedSlot >= 0 && selectedSlot !== index) {
      moveOnPitch(selectedOnPitch!, index);
      setSelectedOnPitch(null);
    } else setSelectedOnPitch(selectedSlot === index ? null : playersOnPitch[index]?.id ?? null);
  };
  const previewPlayer = (index: number): Player | undefined => {
    const starter = playersOnPitch[index];
    return draggedStarter && draggedStarter.id !== starter?.id ? draggedStarter : starter ? draggedReserve : undefined;
  };
  const pitchSlotProps = (index: number): HTMLAttributes<HTMLDivElement> => {
    const starter = playersOnPitch[index];
    const target = previewPlayer(index);
    const activate = () => selectSlot(index);
    return {
      className: target || selectedSlot === index ? css.dropStarter : undefined,
      role: 'button',
      tabIndex: 0,
      'aria-pressed': selectedSlot === index,
      onClick: activate,
      onKeyDown: (event) => {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        activate();
      },
      draggable: !!starter,
      onDragStart: starter ? (event) => {
        event.dataTransfer.setData('text/plain', starter.id);
        event.dataTransfer.effectAllowed = 'move';
        setDraggedId(starter.id);
      } : undefined,
      onDragEnd: () => setDraggedId(null),
      onDragOver: target ? (event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } : undefined,
      onDrop: target ? (event) => {
        event.preventDefault();
        if (event.dataTransfer.getData('text/plain') === target.id) {
          if (target === draggedStarter) moveOnPitch(target.id, index);
          else if (starter) replacePlayer(starter.id, target.id);
        }
        setSelectedOnPitch(null);
        setDraggedId(null);
      } : undefined,
    };
  };
  const fieldStrength = Math.round(playersOnPitch.reduce((sum, player, index) => sum + (player ? positionFit(player, slots[index]).effective : 0), 0)
    / (side.active.length || 1));
  const condition = Math.round(side.active.reduce((sum, player) => sum + player.fitness, 0) / (side.active.length || 1));

  return <section className={css.technical} aria-label="Modo Técnico">
    <h2 className={css.technicalTitle}>{heading}</h2>
      <div className={css.technicalGrid}>
        <Panel title={`Escalação em campo · ${team.name}`} icon="shirt" action={<span className={styles.pill}>Força em campo {fieldStrength} · Condição {condition}%</span>} className={css.pitch}>
          <div className={css.pitchControls}>
            <label className={styles.filterLabel}>Formação
              <select value={formation} onChange={(event) => { changeFormation(event.target.value as Formation); setSelectedOnPitch(null); }}>
                {formations.map((item) => <option key={item} value={item}>{formationLabel(item)}</option>)}
              </select>
            </label>
            <label className={styles.filterLabel}>Postura em campo
              <select value={side.team.lineup.tactic.style} onChange={(event) => changeStyle(event.target.value as PlayingStyle)}>
                {Object.entries(postureLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className={styles.filterLabel}>Marcação em campo
              <select value={side.team.lineup.tactic.markingIntensity} onChange={(event) => changeMarking(event.target.value as MarkingIntensity)}>
                {Object.entries(markingLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {stats && <button className={styles.secondaryButton} aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}><Icon name="trend" size={17} />{showDetails ? 'Ocultar estatísticas completas' : 'Ver estatísticas completas'}</button>}
          </div>
          <TacticalPitch variant="match" formation={formation} players={playersOnPitch} previewPlayer={previewPlayer} getSlotProps={pitchSlotProps} />
          <p className={css.benchHint}>{selectedSlot >= 0 ? `${fitDetail(playersOnPitch[selectedSlot]!, slots[selectedSlot])} Selecione o destino para mover o jogador.`
            : 'Arraste ou selecione dois pontos do campo para reorganizar a equipe.'}</p>
        </Panel>
        <Panel title="Banco de reservas" icon="squad" className={css.bench}>
          <p className={css.benchHint}>{canSubstitute ? 'Arraste um reserva sobre qualquer titular para substituir.' : 'Limite de substituições atingido.'}</p>
          <DataTable caption="Banco de reservas" rows={side.bench} getRowId={(p) => p.id}
            getRowProps={(player) => canSubstitute ? {
              draggable: true,
              onDragStart: (event) => {
                event.dataTransfer.setData('text/plain', player.id);
                event.dataTransfer.effectAllowed = 'move';
                setDraggedId(player.id);
              },
              onDragEnd: () => setDraggedId(null),
            } : {}} columns={[
            { id: 'name', label: 'Jogador', render: (p) => p.name },
            { id: 'position', label: 'Pos.', render: (p) => positionLabels[p.primaryPosition] },
            { id: 'overall', label: 'Força', render: (p) => <strong className={styles.accent}>{p.overall}</strong> },
            { id: 'fitness', label: 'Condição', render: (p) => <Level value={p.fitness} /> },
          ]} />
        </Panel>
      </div>
      {showDetails && stats && <Panel title="Estatísticas completas" icon="trend">
        <DataTable caption="Estatísticas completas" rows={[
          { label: 'Posse de bola', home: `${stats.home.possession}%`, away: `${stats.away.possession}%` },
          { label: 'Finalizações', home: stats.home.shots, away: stats.away.shots },
          { label: 'No alvo', home: stats.home.shotsOnTarget, away: stats.away.shotsOnTarget },
          { label: 'Escanteios', home: stats.home.corners, away: stats.away.corners },
          { label: 'Gols esperados (xG)', home: stats.home.xG.toFixed(2), away: stats.away.xG.toFixed(2) },
        ]} getRowId={(row) => row.label} columns={[
          { id: 'metric', label: 'Estatística', render: (row) => row.label },
          { id: 'home', label: home.name, render: (row) => row.home },
          { id: 'away', label: away.name, render: (row) => row.away },
        ]} />
      </Panel>}
      <form className={`${styles.panel} ${css.substitution}`} onSubmit={(event) => {
        event.preventDefault();
        if (!canSubstitute || !outgoing || !reserves.some((p) => p.id === inId)) return;
        replacePlayer(outId, inId);
      }}>
        <div><h2><Icon name="market" size={21} />Substituição</h2><small>{session.config.maxSubstitutions - side.substitutions} restantes</small></div>
        <label className={styles.filterLabel}>Sai<select value={outgoing?.id ?? ''} onChange={(e) => { setOutId(e.target.value); setInId(''); }}>
          <option value="">Escolher titular</option>{side.active.map((p) => <option key={p.id} value={p.id}>{positionLabels[p.primaryPosition]} · {p.name} · {Math.round(p.fitness)}%{side.yellows[p.id] ? ' · AMARELADO' : ''}</option>)}
        </select></label>
        <label className={styles.filterLabel}>Entra<select value={inId} disabled={!outgoing} onChange={(e) => setInId(e.target.value)}>
          <option value="">Escolher reserva</option>{outgoing && reserves.map((p) => {
            const { compatibility, effective } = positionFit(p, outgoing.primaryPosition);
            return <option key={p.id} value={p.id}>{p.name} · {positionLabels[p.primaryPosition]} · {compatibility}% · Força {Math.round(effective)} · {traitInfo[playerTrait(p)].label}</option>;
          })}
        </select></label>
        <button className={styles.primaryButton} disabled={!outgoing || !inId || !canSubstitute}><Icon name="check" size={18} />Confirmar substituição</button>
      </form>
    </section>;
}
