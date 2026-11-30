import { useState } from 'react';
import { countries, fixtureCount, leagueCatalog } from '../../engine/career/leagueCatalog';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { useGameStore } from '../store/gameStore';
import styles from '../App.module.css';
import css from './LeagueSelection.module.css';

const allIds = leagueCatalog.map((league) => league.id);

export function LeagueSelection() {
  const saved = useGameStore((state) => state.settings?.activeLeagueIds);
  const [selected, setSelected] = useState<string[]>(saved ?? allIds);
  const { startNewGame, navigate, error } = useGameStore();
  const active = leagueCatalog.filter(({ id }) => selected.includes(id));
  const clubs = active.reduce((total, league) => total + league.participants, 0);
  const fixtures = active.reduce((total, league) => total + fixtureCount(league), 0);
  const load = fixtures === 0 ? '—' : fixtures <= 1_200 ? 'Leve' : fixtures <= 2_400 ? 'Moderada' : 'Alta';
  return <main className={styles.selection}>
    <header className={styles.selectionTop}><Brand /><button className={styles.textButton} onClick={() => navigate('menu')}>← Voltar ao início</button></header>
    <div className={styles.selectionIntro}><h1>Selecionar Ligas</h1><p>Escolha os campeonatos jogáveis. Os clubes das outras ligas continuam no mercado.</p></div>
    <div className={css.toolbar}>
      <button className={styles.secondaryButton} type="button" onClick={() => setSelected(allIds)}>Selecionar todas</button>
      <button className={styles.secondaryButton} type="button" onClick={() => setSelected([])}>Desmarcar todas</button>
      <output aria-live="polite">{active.length} ligas · {clubs} clubes · {fixtures.toLocaleString('pt-BR')} jogos de liga por edição · Carga {load.toLocaleLowerCase('pt-BR')}</output>
    </div>
    <form onSubmit={(event) => { event.preventDefault(); if (selected.length) startNewGame(undefined, selected); }}>
      <div className={css.grid}>{Object.entries(countries).map(([id, country]) => <fieldset key={id} className={css.country}>
        <legend><span aria-hidden="true">{country.flag}</span> {country.name}</legend>
        {leagueCatalog.filter((league) => league.country === id).map((league) => <label className={css.league} key={league.id}>
          <input type="checkbox" checked={selected.includes(league.id)} onChange={(event) => setSelected(event.target.checked
            ? [...selected, league.id] : selected.filter((value) => value !== league.id))} />
          <span><strong>{league.name}</strong><small>{league.participants} clubes · {league.legs === 1 ? 'Turno único' : 'Ida e volta'}</small></span>
        </label>)}
      </fieldset>)}</div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={css.footer}>{!selected.length && <p role="status">Selecione pelo menos uma liga para continuar.</p>}
        <button className={styles.primaryButton} disabled={!selected.length}>Escolher clube <Icon name="arrow" size={17} /></button>
      </div>
    </form>
  </main>;
}
