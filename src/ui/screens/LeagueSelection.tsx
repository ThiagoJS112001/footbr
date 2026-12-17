import { useState } from 'react';
import { countries, editionFixtureCount, isSpanishLeague, playableLeagueCatalog, spanishLeagueIds } from '../../engine/career/leagueCatalog';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { useGameStore } from '../store/gameStore';
import styles from '../App.module.css';
import css from './LeagueSelection.module.css';
import { editionLabel } from '../../data/editionCatalog';
import { footbr2027 } from '../../data/editions/footbr-2027';

const allIds = footbr2027 ? [...footbr2027.competitions, ...spanishLeagueIds.slice(1)] : [];
const available = playableLeagueCatalog.filter(({ id }) => allIds.includes(id));

export function LeagueSelection() {
  const { startEditionGame, navigate, error, isAdvancing } = useGameStore();
  const previous = useGameStore((state) => state.source?.edition && !state.selectedTeamId ? state.settings?.activeLeagueIds : undefined);
  const [selected, setSelected] = useState<string[]>(previous ?? allIds);
  const active = available.filter(({ id }) => selected.includes(id));
  const clubs = active.reduce((total, league) => total + league.participants, 0);
  const fixtures = active.reduce((total, league) => total + editionFixtureCount(league, selected), 0);
  const load = fixtures === 0 ? '—' : fixtures <= 1_200 ? 'Leve' : fixtures <= 2_400 ? 'Moderada' : 'Alta';
  return <main className={styles.selection}>
    <header className={styles.selectionTop}><Brand /><button className={styles.textButton} disabled={isAdvancing} onClick={() => navigate('menu')}>← Voltar ao início</button></header>
    <div className={styles.selectionIntro}><span className={styles.eyebrow}>{footbr2027 ? editionLabel(footbr2027) : 'Catálogo indisponível'}</span><h1>Selecionar Ligas</h1><p>Escolha os campeonatos jogáveis. Os clubes das outras ligas continuam no mercado.</p></div>
    <div className={css.toolbar}>
      <button className={styles.secondaryButton} type="button" disabled={isAdvancing} onClick={() => setSelected(allIds)}>Selecionar todas</button>
      <button className={styles.secondaryButton} type="button" disabled={isAdvancing} onClick={() => setSelected([])}>Desmarcar todas</button>
      <output aria-live="polite">{active.length} ligas · {clubs} clubes · {fixtures.toLocaleString('pt-BR')} jogos de liga por edição · Carga {load.toLocaleLowerCase('pt-BR')}</output>
    </div>
    <form onSubmit={(event) => { event.preventDefault(); if (selected.length) void startEditionGame(selected); }}>
      <div className={css.grid}>{Object.entries(countries).map(([id, country]) => <fieldset key={id} className={css.country}>
        <legend><span aria-hidden="true">{country.flag}</span> {country.name}</legend>
        {available.filter((league) => league.country === id && (id !== 'ESP' || league.id === 'ESP-1')).map((league) => <label className={css.league} key={league.id}>
          <input type="checkbox" disabled={isAdvancing} checked={selected.includes(league.id)} onChange={(event) => setSelected(event.target.checked
            ? [...selected, ...(id === 'ESP' ? spanishLeagueIds : [league.id])] : selected.filter((value) => id === 'ESP' ? !isSpanishLeague(value) : value !== league.id))} />
          {id === 'ESP' ? <span><strong>LaLiga, Segunda División e Primera Federación</strong><small>82 clubes · Três divisões integradas</small></span>
            : <span><strong>{league.country === 'BR' ? `Brasileirão ${league.name}` : league.name}</strong><small>{league.participants} clubes · {league.id === 'BR-D' ? 'Grupos e mata-mata' : league.id === 'BR-C' ? 'Turno único e quadrangulares' : league.id === 'BR-B' && selected.includes('BR-A') ? 'Pontos corridos e playoffs' : league.legs === 1 ? 'Turno único' : 'Ida e volta'}</small></span>}
        </label>)}
      </fieldset>)}</div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={css.footer}>{!selected.length && <p role="status">Selecione pelo menos uma liga para continuar.</p>}
        <button className={styles.primaryButton} disabled={!selected.length || isAdvancing}>{isAdvancing ? 'Preparando carreira…' : 'Escolher clube'} <Icon name="arrow" size={17} /></button>
      </div>
    </form>
  </main>;
}
