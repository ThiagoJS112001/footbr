import { useMemo } from 'react';
import { ClipboardList, Database, Megaphone, PlusCircle } from 'lucide-react';
import { decodeSave } from '../../engine/save/save';
import { Brand } from '../components/Brand';
import { ClubBadge } from '../components/ClubBadge';
import { Icon } from '../components/Icon';
import { TacticalPitch } from '../components/TacticalPitch';
import { useGameStore } from '../store/gameStore';
import { readSlot, saveSlotInfo } from '../store/saveSlots';
import { decodeStoredSave } from '../store/saveStorage';
import styles from './Menu.module.css';
import { experimentalCatalogEnabled, footbr2027 } from '../../data/editions/footbr-2027';

function findSavedSlot() {
  return [0, 1, 2, 3].find((slot) => {
    try {
      const raw = readSlot(slot);
      if (!raw) return false;
      if (saveSlotInfo(raw)) return true;
      const { career } = decodeSave(decodeStoredSave(raw));
      return career.league.teams.some(({ id }) => id === career.selectedTeamId);
    } catch {
      return false;
    }
  });
}

const features = [
  'Monte a escalação e ajuste as táticas do seu clube.',
  'Negocie transferências e desenvolva jogadores na base.',
];

export function Menu() {
  const { startNewGame, league, selectedTeamId, navigate, error, live, isAdvancing, loadGame, saveStatus, lineup, season, source } = useGameStore();
  const savedSlot = useMemo(findSavedSlot, [saveStatus]);
  const formation = lineup?.tactic.formation ?? '4-4-2';
  const official = footbr2027?.status === 'official' ? footbr2027 : null;
  const club = league?.teams.find(({ id }) => id === selectedTeamId);

  return <main className={styles.menu}>
    <header className={styles.header}>
      <Brand />
      <span>FUTEBOL. DO SEU JEITO.</span>
    </header>
    <div className={styles.columns}>
      <section className={styles.intro}>
        <div className={styles.kicker}>Uma nova carreira no futebol</div>
        <h1>Seu clube.<br />Sua <em>história.</em></h1>
        <p>{official ? 'Escolha as ligas jogáveis e assuma um clube da base local do FootBR 2027.' : 'Escolha seu clube. A cada nova carreira, o jogo sorteia nomes e gera elencos fictícios.'}</p>
        <div className={styles.actions}>
          <button className={styles.newGame} disabled={!!live || isAdvancing} onClick={() => official ? navigate('league-selection') : startNewGame()}>
            <PlusCircle aria-hidden="true" /> Novo jogo <Icon name="next" />
          </button>
          <button disabled={!selectedTeamId && (savedSlot === undefined || !!live || isAdvancing)}
            onClick={() => selectedTeamId ? navigate('dashboard') : loadGame(savedSlot)}>
            {source?.edition && club ? <ClubBadge name={club.name} image={club.identity?.facts.image} /> : <Icon name="match" />} {live ? 'Retomar partida' : 'Continuar jogo'} <Icon name="next" />
          </button>
          {!official && footbr2027 && experimentalCatalogEnabled && <button disabled={!!live || isAdvancing} onClick={() => navigate('league-selection')}>
            <Database aria-hidden="true" /> Experimentar catálogo local <Icon name="next" />
          </button>}
        </div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </section>

      <section className={styles.panel}>
        <div className={styles.panelHeading}><h2><Megaphone aria-hidden="true" /> Recursos da carreira</h2></div>
        <ul className={styles.features}>
          <li><Icon name="check" size={18} /> {official ? 'Escolha entre dez campeonatos jogáveis.' : 'Dispute três divisões com acesso e rebaixamento.'}</li>
          {features.map((feature) => <li key={feature}><Icon name="check" size={18} /> {feature}</li>)}
        </ul>
      </section>

      <section className={`${styles.panel} ${styles.tactics}`}>
        <div className={styles.panelHeading}><h2><ClipboardList aria-hidden="true" /> Configuração da temporada</h2></div>
        <div className={styles.pitch}><TacticalPitch formation={formation} /></div>
        <div className={styles.seasonInfo}>
          <div><Icon name="lineup" /><span>Formação</span><strong>{formation}</strong></div>
          <div><Database aria-hidden="true" /><span>Base</span><strong>{source?.edition?.name ?? (source ? 'Importada' : official?.name ?? 'Fictícia')}</strong></div>
          <div><Icon name="calendar" /><span>Temporada</span><strong>{season}</strong></div>
        </div>
      </section>
    </div>
    <div className={styles.numbers} aria-label="Formato do campeonato">
      <div><Icon name="squad" /><strong>{official?.clubCount ?? 60}</strong><span>clubes</span></div>
      <div><Icon name="cup" /><strong>{official?.competitions.length ?? 3}</strong><span>divisões</span></div>
    </div>
    <footer className={styles.footer}><span>UM NOVO JEITO DE VIVER O FUTEBOL.</span><span>FootBR · Manager de Futebol</span></footer>
  </main>;
}
