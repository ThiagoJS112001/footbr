import { useMemo, useState } from 'react';
import { maxSaveBytes } from '../../engine/save/save';
import { useGameStore } from '../store/gameStore';
import { readSlot, saveSlotInfo } from '../store/saveSlots';
import styles from '../App.module.css';

const slotNames = ['Automático', 'Slot 1', 'Slot 2', 'Slot 3'];

function describeSlot(name: string, index: number, inMatch: boolean) {
  if (inMatch) return { label: name, occupied: false };
  let raw: string | null = null;
  try {
    raw = readSlot(index);
    const info = raw && saveSlotInfo(raw);
    if (info) return { label: `${name} · ${info.teamName} · T${info.season}`, occupied: true };
  } catch {
    return { label: raw === null ? name : `${name} · Save inválido`, occupied: raw !== null };
  }
  return { label: raw === null ? `${name} · Vazio` : name, occupied: raw !== null };
}

export function SaveControls({ compact = false, manageOnly = false }: { compact?: boolean; manageOnly?: boolean }) {
  const { selectedTeamId, live, isAdvancing, saveGame, loadGame, deleteGame, exportGame, importGame, season, saveStatus } = useGameStore();
  const [slot, setSlot] = useState(0);
  const inMatch = !!live;
  const slots = useMemo(() => slotNames.map((name, index) => describeSlot(name, index, inMatch)), [inMatch, saveStatus]);
  const canLoad = !inMatch && !isAdvancing;
  const hasSelectedSave = slots[slot].occupied;
  const deleteSelected = () => {
    if (window.confirm(`Excluir o save do arquivo “${slotNames[slot]}”? A exclusão é permanente.`)) void deleteGame(slot);
  };
  return <div className={compact ? styles.saveCompact : styles.controls}>
    <label className={styles.filterLabel}>Arquivo<select value={slot} disabled={isAdvancing} onChange={(e) => setSlot(Number(e.target.value))}>
      {slots.map(({ label }, index) => <option value={index} key={index}>{label}</option>)}
    </select></label>
    {!manageOnly && selectedTeamId && <button className={styles.secondaryButton} disabled={isAdvancing} onClick={() => saveGame(slot)}>Salvar</button>}
    <button className={styles.secondaryButton} disabled={!canLoad || !hasSelectedSave} onClick={() => loadGame(slot)}>Carregar</button>
    <button className={styles.secondaryButton} disabled={!canLoad || !hasSelectedSave} onClick={deleteSelected}>Excluir save</button>
    {!manageOnly && selectedTeamId && <button className={styles.textButton} onClick={() => {
      const raw = exportGame();
      if (!raw) return;
      const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `footbr-temporada-${season}.json`; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}>Exportar save</button>}
    {!manageOnly && <label className={styles.importLabel}>Importar save<input type="file" accept=".json,application/json" disabled={!canLoad} onChange={async (e) => {
      const file = e.target.files?.[0];
      if (file) {
        try { if (file.size > maxSaveBytes) throw new Error('Arquivo muito grande.'); importGame(await file.text()); }
        catch { useGameStore.setState({ error: 'Não foi possível ler o arquivo de save.' }); }
      }
      e.target.value = '';
    }} /></label>}
    {manageOnly && saveStatus && <span role="status">{saveStatus}</span>}
  </div>;
}
