import { createHash } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { playableLeagueCatalog } from '../src/engine/career/leagueCatalog';
import { advanceCalendar } from '../src/engine/career/internationalCalendar';
import { seasonComplete } from '../src/engine/career/progression';
import { allWorldLeagues, worldTeams } from '../src/engine/career/world';
import { encodeSave, maxSaveBytes } from '../src/engine/save/save';
import { careerOf, initialGameData, useGameStore } from '../src/ui/store/gameStore';

const state = useGameStore.getState;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const snapshot = () => encodeSave({ career: careerOf(state()), progress: null, lastRound: state().lastRound,
  lastCompetition: state().lastCompetition, lastCupRound: state().lastCupRound });

afterEach(() => {
  vi.unstubAllGlobals();
  useGameStore.setState(initialGameData);
});

it('retoma as 13 ligas a cada uma das dez viradas e reimporta o arquivo grande', async () => {
  const slots = new Map<number, string>();
  vi.stubGlobal('window', { footbrDesktop: {
    writeSave: (slot: number, data: string) => { slots.set(slot, data); },
    readSave: (slot: number) => slots.get(slot) ?? null,
  } });
  await state().startEditionGame(playableLeagueCatalog.map(({ id }) => id), 20270301);
  state().selectTeam(state().league!.teams[0].id);
  state().renameCoach('Treinadora FootBR');
  state().sponsor('raiz');
  expect(state().error).toBeNull();
  const clubIds = (career = careerOf(state())) => worldTeams(career).map(({ id }) => id).sort();
  const initialIds = clubIds();
  expect(initialIds).toHaveLength(448);
  expect(state().settings?.activeLeagueIds).toHaveLength(13);

  function reload(slot: number, expected: string) {
    useGameStore.setState(initialGameData);
    state().loadGame(slot);
    expect(state().error).toBeNull();
    expect(state().saveStatus).toBe('Save carregado');
    expect(digest(snapshot())).toBe(expected);
  }

  for (let season = 1; season <= 10; season++) {
    useGameStore.setState(advanceCalendar(careerOf(state()), undefined, true));
    expect(seasonComplete(careerOf(state()))).toBe(true);
    if (season === 1 || season === 10) {
      const expected = digest(snapshot());
      state().saveGame(1);
      expect(state().saveStatus).toBe('Salvo no slot 1');
      reload(1, expected);
    }
    if (season === 10) {
      const exported = state().exportGame()!;
      expect(exported).toBeTruthy();
      const size = Buffer.byteLength(exported);
      expect(size).toBeGreaterThan(40_000_000);
      expect(size).toBeLessThan(maxSaveBytes);
      expect(slots.get(1)!.length).toBeGreaterThan(950_000);
      const expected = digest(exported);
      useGameStore.setState(initialGameData);
      state().importGame(exported);
      expect(state().error).toBeNull();
      expect(state().saveStatus).toBe('Salvo automaticamente');
      expect(digest(snapshot())).toBe(expected);
    }
    state().beginNextSeason();
    expect(state().error).toBeNull();
    expect(state().saveStatus).toBe('Salvo automaticamente');
    const expected = digest(snapshot());
    reload(0, expected);
    const loaded = careerOf(state());
    expect(loaded.season).toBe(season + 1);
    expect(loaded.systems.coach?.name).toBe('Treinadora FootBR');
    expect(clubIds(loaded)).toEqual(initialIds);
    const players = [...worldTeams(loaded).flatMap(({ squad }) => squad), ...loaded.freeAgents];
    expect(new Set(players.map(({ id }) => id)).size).toBe(players.length);
    const sponsors = loaded.systems.sponsors!;
    expect(new Set(sponsors.map(({ teamId }) => teamId)).size).toBe(sponsors.length);
    expect(sponsors.length).toBeGreaterThan(360);
    expect(allWorldLeagues(loaded).filter(({ schedule }) => schedule.length)).toHaveLength(13);
  }
}, 240_000);

it('só confirma o slot do desktop quando o arquivo gravado pode ser lido', async () => {
  const readSave = vi.fn<() => string | null>().mockReturnValue(null);
  vi.stubGlobal('window', { footbrDesktop: { writeSave: vi.fn(), readSave } });
  await state().startEditionGame(['BR-A'], 20270301);
  state().selectTeam(state().league!.teams[0].id);
  expect(readSave).toHaveBeenCalledWith(0);
  expect(state().saveStatus).toBe('Falha ao salvar');
  expect(state().exportGame()).toBeTruthy();
});
