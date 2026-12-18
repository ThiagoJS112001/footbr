import { allWorldLeagues, arrangeDivisions, worldLeagues, worldTeams, completedRounds } from '../../engine/career/world';
import { brasileirao2026 } from '../../data/brasileirao-2026';
import { createImportedCareer } from '../../engine/career/imported';
import { create } from 'zustand';
import { autoPickLineup, LineupUnavailableError } from '../../engine/league';
import { formationSlots, lineupSlotIds, maxReserves, validateLineup } from '../../engine/league/lineup';
import { advanceRoundClock, completeRoundSession, managedRoundMatch, roundEndClock, startRound, stepRound } from '../../engine/league/season';
import type { RoundSession } from '../../engine/league/season';
import { changeMatchFormation, changeMatchMarking, changeMatchStyle, moveMatchPlayer, substitutePlayer } from '../../engine/simulation/simulateMatch';
import type { League, Tactic } from '../../engine/models';
import type { Formation, MarkingIntensity, PlayingStyle } from '../../engine/models/Tactic';
import { buyPlayer, createCareer, leagueSeed, nextSeason, seasonSeed, sellPlayer } from '../../engine/career/career';
import { negotiateRenewal } from '../../engine/career/renewals';
import { finePlayer } from '../../engine/career/discipline';
import type { CoachBet, RenewalTerms, SponsorId } from '../../engine/career/types';
import { coachOf, nameCoach, respondBet, setCoach } from '../../engine/career/coach';
import { needsSeasonSponsor, prepareAiSponsors, seasonSponsorMessage, signSponsor } from '../../engine/career/sponsors';
import { offerYouth, scoutYouth } from '../../engine/career/youthMarket';
import type { Career } from '../../engine/career/career';
import { decodeSave, encodeSave, maxSaveBytes, validateSaveProgress } from '../../engine/save/save';
import type { MatchCommand, SaveData } from '../../engine/save/save';
import { createSystems, emptySystems } from '../../engine/career/bootstrap';
import { cupLeague, managedCup, resolveBackgroundCup } from '../../engine/career/cup';
import { advanceCoachWeek, finishCareerEvent, repairLineup, seasonComplete, simulateCareerEvent, startCareerEvent, upcomingDecision } from '../../engine/career/progression';
import type { Competition } from '../../engine/career/progression';
import { borrowPlayer, counterOffer, refreshOffers, respondToOffer, toggleWatchPlayer } from '../../engine/career/market';
import { loadLineupPreset, saveLineupPreset } from '../../engine/career/preparation';
import type { LineupPreset } from '../../engine/career/preparation';
import { assessProspect, promoteProspect, releaseProspect } from '../../engine/career/academy';
import { takeJob } from '../../engine/career/board';
import { resetUiPreferences } from './uiStore';
import { decodeStoredSave, encodeStoredLiveSave, encodeStoredSave } from './saveStorage';
import { deleteSlot, readSlot, readSlotData, writeSlot } from './saveSlots';
import { simulationConfig } from '../../engine/simulation/config';
import { completeSeasonAwards } from '../../engine/career/awards';
import { createInternationalCareer } from '../../engine/career/international';
import { advanceCalendar } from '../../engine/career/internationalCalendar';
import { coachSuspended } from '../../engine/career/coach';
import { loadFootbr2027 } from '../../data/editions/footbr-2027';

export type GameScreen = 'dashboard' | 'squad' | 'lineup' | 'match' | 'standings' | 'calendar' | 'market' | 'finances' | 'history' | 'cup' | 'academy' | 'board' | 'compare' | 'coach' | 'awards';
export type Screen = 'menu' | 'league-selection' | 'club-selection' | 'data-import' | GameScreen;
export { saveKey } from './saveSlots';

interface GameData extends Omit<Career, 'league' | 'otherLeague' | 'seed'> {
  league: League | null;
  otherLeague: League | null;
  seed: number | null;
  currentRound: number;
  screen: Screen;
  isAdvancing: boolean;
  error: string | null;
  message: string | null;
  saveStatus: string;
  live: RoundSession | null;
  commands: MatchCommand[];
  lastRound: number | null;
  paused: boolean;
  speed: number;
  liveCompetition: Competition;
  lastCompetition: Competition;
  lastCupRound: number | null;
}

interface GameActions {
  savePreset: (name: LineupPreset) => void;
  loadPreset: (name: LineupPreset) => void;
  watchPlayer: (id: string) => void;
  borrow: (id: string) => void;
  counter: (id: string, amount: number) => void;
  startNewGame: (seed?: number, leagues?: string[]) => void;
  startEditionGame: (leagues: string[], seed?: number) => Promise<void>;
  startImportedGame: (career: Career) => void;
  startBrasileiraoGame: () => void;
  startCustomGame: (career: Career) => void;
  selectTeam: (teamId: string) => void;
  navigate: (screen: Exclude<Screen, 'club-selection'>) => void;
  updateTactic: (patch: Partial<Tactic>) => void;
  pickPlayer: (slot: number, playerId: string) => void;
  toggleReserve: (playerId: string, replacedId?: string) => void;
  autoLineup: () => void;
  advanceRound: () => Promise<void>;
  advanceToDecision: () => Promise<void>;
  advanceCalendarWeek: () => Promise<void>;
  kickOff: () => void;
  tickMatch: () => void;
  finishMatchNow: () => void;
  togglePause: () => void;
  setSpeed: (speed: number) => void;
  changeStyle: (style: PlayingStyle) => void;
  changeMarking: (intensity: MarkingIntensity) => void;
  substitute: (outId: string, inId: string) => void;
  changeFormation: (formation: Formation) => void;
  moveOnPitch: (id: string, slot: number) => void;
  buy: (id: string, offer: number, salary: number, years: number) => void;
  sell: (id: string) => void;
  renew: (id: string, terms: RenewalTerms | null) => void;
  fine: (id: string) => void;
  respondOffer: (id: string, accept: boolean) => void;
  assessYouth: (id: string) => void;
  promoteYouth: (id: string) => void;
  releaseYouth: (id: string) => void;
  acceptJob: (id: string, salary?: number) => void;
  renameCoach: (name: string) => void;
  coachWeek: () => void;
  coachBet: (matchId: string, response: CoachBet['selection'] | 'declined' | 'reported', stake?: number) => void;
  sponsor: (id: SponsorId, terminate?: boolean) => void;
  scoutYouthMarket: (id: string) => void;
  offerYouthMarket: (id: string, fee: number) => void;
  beginNextSeason: () => void;
  saveGame: (slot?: number) => void;
  loadGame: (slot?: number) => void;
  deleteGame: (slot: number) => Promise<void>;
  exportGame: () => string | null;
  importGame: (raw: string) => void;
}

export const initialGameData: GameData = {
  source: undefined, settings: undefined, additionalLeagues: undefined,
  league: null, otherLeague: null, extraLeague: undefined, selectedTeamId: null, currentRound: 1, seed: null, season: 1,
  screen: 'menu', isAdvancing: false, error: null, message: null, saveStatus: '',
  lineup: null, finances: [], history: [], freeAgents: [], news: [], live: null, commands: [], lastRound: null, paused: true, speed: 1,
  systems: emptySystems, liveCompetition: 'league', lastCompetition: 'league', lastCupRound: null,
};

export function careerOf(state: GameData): Career {
  if (!state.league || !state.otherLeague || state.seed === null || !state.selectedTeamId) throw new Error('Escolha um clube primeiro.');
  const { league, otherLeague, extraLeague, additionalLeagues, settings, seed, selectedTeamId, season, lineup, finances, history, freeAgents, news, systems, source } = state;
  return { league, otherLeague, extraLeague, additionalLeagues, settings, seed, selectedTeamId, season, lineup, finances, history, freeAgents, news, systems, source };
}
function replay(data: SaveData, checkpoint?: { session: RoundSession; commands: MatchCommand[] }): RoundSession | null {
  if (!data.progress) return null;
  const c = data.career;
  const competition = data.progress.competition ?? 'league';
  const cup = competition === 'league' ? undefined : managedCup(c, competition);
  const version = data.progress.engineVersion ?? (worldTeams(c).every((t) => t.squad.every((p) => p.trait === undefined)) ? 1 : 2);
  const config = version === 1 ? { ...simulationConfig, personality: false } : version === 2 ? { ...simulationConfig, legacyPositions: true as const } : simulationConfig;
  let live = checkpoint?.session ?? startRound(cup ? cupLeague(c, cup) : c.league, cup ? (seasonSeed(c) ^ 0xc0ffee) >>> 0 : leagueSeed(c, c.league),
    { ...(c.lineup ? { [c.selectedTeamId!]: c.lineup } : {}), ...data.progress.lineups }, config,
    c.settings || data.progress.compactRivals ? c.selectedTeamId! : undefined);
  const fixture = live.fixtures.find((match) => match.homeTeamId === c.selectedTeamId || match.awayTeamId === c.selectedTeamId);
  const kickoff = fixture ? live.kickoffs[fixture.id] : live.clock;
  const clock = data.progress.clock ?? kickoff + data.progress.minute;
  if (clock < kickoff) throw new Error('Relógio da rodada inválido no save.');
  for (const command of data.progress.commands.slice(checkpoint?.commands.length ?? 0)) {
    live = advanceRoundClock(live, kickoff + command.minute);
    live = applyCommand(live, c.selectedTeamId!, command);
  }
  live = advanceRoundClock(live, clock);
  if (live.clock !== clock || data.progress.clock !== undefined && (managedRoundMatch(live, c.selectedTeamId)?.minute ?? 0) !== data.progress.minute) {
    throw new Error('Minuto da partida incompatível com a rodada salva.');
  }
  return live;
}
function applyCommand(live: RoundSession, teamId: string, command: MatchCommand): RoundSession {
  let found = false;
  const games = live.games.map((game) => {
    if (game.home.team.id !== teamId && game.away.team.id !== teamId) return game;
    found = true;
    switch (command.type) {
      case 'style': return changeMatchStyle(game, teamId, command.style);
      case 'marking': return changeMatchMarking(game, teamId, command.intensity);
      case 'substitution': return substitutePlayer(game, teamId, command.outId, command.inId, command.freePositioning);
      case 'formation': return changeMatchFormation(game, teamId, command.formation);
      case 'position': return moveMatchPlayer(game, teamId, command.playerId, command.slot);
    }
  });
  if (!found) throw new Error('Seu clube não está nesta partida.');
  return { ...live, games };
}

function saveProgress(state: GameData): SaveData['progress'] {
  const { live } = state;
  if (!live) return null;
  const lineups = Object.fromEntries([...live.games.flatMap((game) => [[game.home.team.id, game.initialHomeLineup], [game.away.team.id, game.initialAwayLineup]]),
    ...live.forfeits.flatMap((match) => [[match.homeTeamId, match.homeLineup], [match.awayTeamId, match.awayLineup]])].filter((entry) => entry[1] !== null));
  return { minute: managedRoundMatch(live, state.selectedTeamId)?.minute ?? 0, clock: live.clock,
    ...(live.games.some((game) => game.config.compact) ? { compactRivals: true as const } : {}),
    commands: state.commands, competition: state.liveCompetition, lineups,
    engineVersion: live.games[0]?.config.personality === false ? 1 : live.games[0]?.config.legacyPositions ? 2 : 3 };
}

function saveData(state: GameData, progress: SaveData['progress']): SaveData {
  return { career: careerOf(state), progress, lastRound: state.lastRound, lastCompetition: state.lastCompetition, lastCupRound: state.lastCupRound };
}

export const useGameStore = create<GameData & GameActions>((set, get) => {
  let liveBase: { fixtures: RoundSession['fixtures']; league: League | null; systems: Career['systems'];
    data: SaveData; serialized: string; bytes: number;
    checkpoint?: { session: RoundSession; commands: MatchCommand[] } } | undefined;
  let latestSave = 0;
  const fail = (error: unknown) => set({ error: error instanceof Error ? error.message : 'Não foi possível concluir a ação.' });
  const autoSave = () => get().saveGame(0);
  const liveCommand = (create: (minute: number) => MatchCommand) => {
    try {
      const { live, selectedTeamId, paused, commands } = get();
      if (!live || !selectedTeamId) return;
      if (!paused) throw new Error('Pause a partida para ajustar a equipe.');
      const managed = managedRoundMatch(live, selectedTeamId);
      if (!managed) throw new Error('Seu clube não está em campo.');
      const command = create(managed.minute);
      set({ live: applyCommand(live, selectedTeamId, command), commands: [...commands, command], error: null });
      autoSave();
    } catch (error) { fail(error); }
  };
  const ensureIdle = (requireClub = true) => {
    if (get().live || get().isAdvancing) throw new Error('Conclua a partida antes de alterar a carreira.');
    if (requireClub && get().systems.board.status === 'dismissed') throw new Error('Escolha um novo emprego antes de gerenciar um clube.');
  };
  const currentLineup = () => {
    const s = get();
    const team = s.league!.teams.find((t) => t.id === s.selectedTeamId)!;
    try { return s.lineup ?? autoPickLineup(team, undefined, true); }
    catch (error) { if (error instanceof LineupUnavailableError) return null; throw error; }
  };
  const commitCareer = (next: Career, competition: Competition, round: number, lastLeagueRound = get().lastRound) => {
    const pending = next.league.schedule.find((r) => r.matches.some((m) => m.status !== 'finished'));
    const previous = get().league;
    const renewed = previous?.teams[0].countryId === 'ESP' && previous.phases?.year !== next.league.phases?.year;
    set({ ...next, live: null, commands: [], currentRound: pending?.round ?? next.league.schedule.length,
      lastRound: competition === 'league' && round > 0 ? round : renewed ? null : lastLeagueRound,
      lastCompetition: competition, lastCupRound: competition !== 'league' ? round : null, paused: true, isAdvancing: false, error: null });
    autoSave();
  };
  const updateCareer = (operation: (c: Career) => Career, message: string, requireClub = true) => {
    try {
      ensureIdle(requireClub);
      set({ ...operation(careerOf(get())), error: null, message });
      autoSave();
    } catch (error) { fail(error); }
  };
  const trade = (operation: (c: Career) => Career, message: string) => {
    try {
      ensureIdle();
      const before = careerOf(get());
      let next = operation(before);
      const previousIds = new Set(before.league.teams.find((t) => t.id === before.selectedTeamId)!.squad.map((p) => p.id));
      const squad = next.league.teams.find((t) => t.id === next.selectedTeamId)!.squad;
      const rosterIds = new Set(squad.map((p) => p.id));
      const draft = next.lineup ?? before.lineup;
      next = draft && draft.starterIds.every((id) => rosterIds.has(id))
        ? { ...next, lineup: { ...draft, substituteIds: draft.substituteIds.filter((id) => rosterIds.has(id)) } }
        : repairLineup(next, draft);
      if (next.lineup) {
        const newcomers = squad.filter((p) => !previousIds.has(p.id) && !p.injury && !p.discipline.suspendedMatches && !next.lineup!.starterIds.includes(p.id));
        next.lineup = { ...next.lineup, substituteIds: [...new Set([...next.lineup.substituteIds, ...newcomers.map((p) => p.id)])].slice(0, maxReserves) };
      }
      set({ ...next, error: null, message }); autoSave();
    }
    catch (error) { fail(error); }
  };
  const restore = (raw: string) => {
    ensureIdle(false);
    const data = decodeSave(raw);
    const live = replay(data);
    resetUiPreferences();
    const pending = data.career.league.schedule.find((r) => r.matches.some((m) => m.status !== 'finished'));
    set({ ...initialGameData, ...data.career, currentRound: pending?.round ?? data.career.league.schedule.length, live, commands: data.progress?.commands ?? [], lastRound: data.lastRound,
      liveCompetition: data.progress?.competition ?? 'league', lastCompetition: data.lastCompetition ?? 'league', lastCupRound: data.lastCupRound ?? null,
      screen: live ? 'match' : 'dashboard', paused: true, message: 'Carreira carregada.', saveStatus: 'Save carregado' });
  };
  return {
    ...initialGameData,
    startBrasileiraoGame: () => {
      try { get().startImportedGame(createImportedCareer(brasileirao2026, 2026)); }
      catch (error) { fail(error); }
    },
    startImportedGame: (career) => {
      try {
        if (get().live || get().isAdvancing) throw new Error('Conclua a partida antes de iniciar outra carreira.');
        if (!career.source || career.selectedTeamId !== null) throw new Error('Base inicial de carreira inválida.');
        resetUiPreferences();
        set({ ...initialGameData, ...structuredClone(career), screen: 'club-selection' });
      } catch (error) { fail(error); }
    },
    startCustomGame: (career) => {
      ensureIdle(false);
      resetUiPreferences();
      set({ ...initialGameData, ...career, screen: 'club-selection' });
    },
    startNewGame: (providedSeed, leagues) => {
      try {
        if (get().live) throw new Error('Conclua a partida antes de iniciar outra carreira.');
        const seed = providedSeed ?? crypto.getRandomValues(new Uint32Array(1))[0];
        resetUiPreferences();
        set({ ...initialGameData, ...(leagues ? createInternationalCareer(seed, leagues) : createCareer(seed, true)), screen: 'club-selection' });
      } catch (error) { fail(error); }
    },
    startEditionGame: async (leagues, providedSeed) => {
      if (get().live || get().isAdvancing) return;
      set({ isAdvancing: true, error: null });
      try {
        const catalog = await loadFootbr2027();
        const seed = providedSeed ?? crypto.getRandomValues(new Uint32Array(1))[0];
        const career = createInternationalCareer(seed, leagues, catalog);
        resetUiPreferences();
        set({ ...initialGameData, ...career, screen: 'club-selection' });
      } catch (error) { set({ isAdvancing: false }); fail(error); }
    },
    selectTeam: (teamId) => {
      if (get().screen !== 'club-selection') return;
      const { league, otherLeague, extraLeague, additionalLeagues, settings } = get();
      if (!league || !otherLeague) return;
      const world = { league, otherLeague, extraLeague, additionalLeagues, settings };
      const own = worldLeagues(world).find((l) => l.teams.some((t) => t.id === teamId));
      if (!own) return;
      const team = own.teams.find((t) => t.id === teamId)!;
      try {
        const career = careerOf({ ...get(), ...arrangeDivisions(allWorldLeagues(world), own), selectedTeamId: teamId,
          finances: [{ teamId, season: 1, round: 0, description: 'Saldo inicial', amount: 0, balance: team.budget }],
          news: [`Você assumiu o comando de ${team.name}.`] });
        const systems = { ...createSystems(career), cup: career.systems.cup };
        const initialized = { ...career, systems };
        const ready = resolveBackgroundCup(prepareAiSponsors(setCoach(initialized, coachOf(initialized))));
        set({ ...refreshOffers(ready, 1), screen: 'dashboard', error: null });
        autoSave();
      } catch (error) { fail(error); }
    },
    navigate: (screen) => {
      if (screen === 'league-selection' && (get().live || get().isAdvancing)) return;
      if (screen !== 'menu' && screen !== 'data-import' && screen !== 'league-selection' && (!get().league || !get().selectedTeamId)) return;
      if (screen === 'awards' && !get().live && !get().isAdvancing) {
        const prior = careerOf(get());
        if (!seasonComplete(prior)) return;
        const next = completeSeasonAwards(prior);
        set({ ...next, screen, error: null, message: null });
        if (next !== prior) autoSave();
        return;
      }
      set({ screen: get().live && screen !== 'menu' ? 'match' : screen, error: null, message: null });
    },
    autoLineup: () => {
      try { ensureIdle(); set({ lineup: autoPickLineup(get().league!.teams.find((t) => t.id === get().selectedTeamId)!, undefined, true), error: null }); autoSave(); }
      catch (error) {
        if (error instanceof LineupUnavailableError) { set({ lineup: null, error: null }); autoSave(); }
        else fail(error);
      }
    },
    updateTactic: (patch) => {
      try {
        ensureIdle();
        const c = careerOf(get());
        const team = c.league.teams.find((t) => t.id === c.selectedTeamId)!;
        const tactic = { ...team.defaultTactic, ...patch };
        formationSlots(tactic.formation);
        if (!['defensive', 'balanced', 'attacking'].includes(tactic.style) || !['low', 'medium', 'high'].includes(tactic.markingIntensity)) throw new Error('Tática inválida.');
        const updated = { ...team, defaultTactic: tactic };
        const previous = get().lineup;
        let lineup = previous;
        try {
          if (!previous || tactic.formation !== previous.tactic.formation) {
            lineup = autoPickLineup(updated, previous ?? undefined, true, true, false, true);
            if (previous) lineup.substituteIds = previous.substituteIds.filter((id) => !lineup!.starterIds.includes(id));
          } else lineup = { ...previous, tactic };
        } catch (error) { if (error instanceof LineupUnavailableError) lineup = null; else throw error; }
        set({ league: { ...c.league, teams: c.league.teams.map((t) => t.id === team.id ? updated : t) }, lineup, error: null });
        autoSave();
      } catch (error) { fail(error); }
    },
    pickPlayer: (slot, playerId) => {
      try {
        ensureIdle();
        const lineup = structuredClone(currentLineup());
        if (!lineup) throw new Error('Não há jogadores suficientes para esta formação.');
        const team = get().league!.teams.find((t) => t.id === get().selectedTeamId)!;
        const slots = formationSlots(lineup.tactic.formation);
        lineup.starterIds = lineupSlotIds(lineup, team.squad).map((id, index) => id ?? lineup.starterIds[index]);
        const player = team.squad.find((p) => p.id === playerId);
        if (!player || !slots[slot] || player.injury || player.discipline.suspendedMatches) throw new Error('Jogador indisponível para a escalação.');
        const previous = lineup.starterIds.indexOf(playerId);
        const displacedId = lineup.starterIds[slot];
        const displaced = team.squad.find((p) => p.id === displacedId)!;
        if (previous !== -1 && previous !== slot) {
          if (displaced.injury || displaced.discipline.suspendedMatches) throw new Error('Substitua o titular indisponível por alguém do banco ou da lista de não relacionados.');
          lineup.starterIds[previous] = displaced.id;
        }
        lineup.starterIds[slot] = playerId;
        lineup.positions = Object.fromEntries(lineup.starterIds.map((id, i) => [id, slots[i]]));
        lineup.substituteIds = lineup.substituteIds.flatMap((id) => id !== playerId ? [id] : displaced.injury || displaced.discipline.suspendedMatches ? [] : [displacedId]);
        validateLineup(team, lineup, true);
        set({ lineup, error: null }); autoSave();
      } catch (error) { fail(error); }
    },
    toggleReserve: (playerId, replacedId) => {
      try {
        ensureIdle();
        const lineup = structuredClone(currentLineup());
        if (!lineup) throw new Error('Escale os titulares antes de escolher os reservas.');
        const team = get().league!.teams.find((t) => t.id === get().selectedTeamId)!;
        const player = team.squad.find((p) => p.id === playerId);
        const alreadyOnBench = lineup.substituteIds.includes(playerId);
        if (!player || lineup.starterIds.includes(playerId) || (!alreadyOnBench && (player.injury || player.discipline.suspendedMatches))) throw new Error('Jogador indisponível para o banco.');
        if (replacedId) {
          if (!lineup.substituteIds.includes(replacedId) || lineup.substituteIds.includes(playerId)) throw new Error('Escolha um reserva para a troca.');
          lineup.substituteIds = lineup.substituteIds.map((id) => id === replacedId ? playerId : id);
        } else {
          if (!alreadyOnBench && lineup.substituteIds.length >= maxReserves) throw new Error('O banco está cheio. Troque com um dos reservas.');
          lineup.substituteIds = alreadyOnBench ? lineup.substituteIds.filter((id) => id !== playerId) : [...lineup.substituteIds, playerId];
        }
        validateLineup(team, lineup, true);
        set({ lineup, error: null }); autoSave();
      } catch (error) { fail(error); }
    },
    advanceRound: async () => {
      const { league, selectedTeamId, isAdvancing, live } = get();
      if (!league || !selectedTeamId || isAdvancing || live || seasonComplete(careerOf(get()))) return;
      set({ isAdvancing: true, error: null });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (get().league !== league) return;
      try {
        const c = careerOf(get());
        if (needsSeasonSponsor(c)) throw new Error(seasonSponsorMessage);
        const lineup = currentLineup();
        const result = simulateCareerEvent({ ...c, lineup }, lineup);
        commitCareer(result.career, result.competition, result.round);
        if (get().screen !== 'menu') set({ screen: seasonComplete(result.career) ? 'awards' : 'dashboard' });
      } catch (error) { set({ isAdvancing: false }); fail(error); }
    },
    advanceToDecision: async () => {
      const { league, selectedTeamId, isAdvancing, live } = get();
      if (!league || !selectedTeamId || isAdvancing || live) return;
      let career = careerOf(get());
      if (needsSeasonSponsor(career)) { fail(new Error(seasonSponsorMessage)); return; }
      let reason = upcomingDecision(career);
      if (reason) { set({ message: reason, error: null }); return; }
      set({ isAdvancing: true, error: null, message: null });
      let last: ReturnType<typeof simulateCareerEvent> | undefined;
      let lastLeagueRound = get().lastRound;
      let played = 0;
      try {
        while (!reason) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (get().league !== league || !get().isAdvancing) return;
          const lineup = last ? career.lineup : currentLineup();
          last = simulateCareerEvent({ ...career, lineup }, lineup);
          career = last.career;
          played++;
          if (last.competition === 'league') lastLeagueRound = last.round;
          reason = upcomingDecision(career);
        }
      } catch (error) {
        if (last) commitCareer(career, last.competition, last.round, lastLeagueRound);
        set({ isAdvancing: false });
        fail(error);
        return;
      }
      if (last) commitCareer(career, last.competition, last.round, lastLeagueRound);
      if (seasonComplete(career)) get().navigate('awards');
      else set({ message: `${played} rodada(s) simulada(s). ${reason}` });
    },
    advanceCalendarWeek: async () => {
      try {
        ensureIdle();
        const career = careerOf(get());
        if (!career.settings) return;
        set({ isAdvancing: true });
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        if (get().league !== career.league || !get().isAdvancing) return;
        const next = completeSeasonAwards(advanceCalendar(career, career.settings.day + 7));
        const renewed = career.league.phases?.year !== next.league.phases?.year && career.league.teams[0].countryId === 'ESP';
        set({ ...next, ...(renewed ? { lastRound: null, currentRound: next.league.schedule[0]?.round ?? 0 } : {}), isAdvancing: false, error: null });
        autoSave();
      } catch (error) { set({ isAdvancing: false }); fail(error); }
    },
    kickOff: () => {
      try {
        ensureIdle();
        let c = careerOf(get());
        if (needsSeasonSponsor(c)) throw new Error(seasonSponsorMessage);
        if (c.settings) {
          c = repairLineup(advanceCalendar(c), c.lineup);
          const previous = get().league!;
          const renewed = previous.phases?.year !== c.league.phases?.year && previous.teams[0].countryId === 'ESP';
          set({ ...c, ...(renewed ? { lastRound: null, currentRound: c.league.schedule[0]?.round ?? 0 } : {}) });
          if (seasonComplete(c) || c.systems.board.status === 'dismissed' || coachSuspended(c)) {
            set({ ...completeSeasonAwards(c), screen: seasonComplete(c) ? 'awards' : 'coach' }); autoSave(); return;
          }
        }
        const lineup = currentLineup();
        const { session, competition } = startCareerEvent(c, lineup, true);
        const fixture = session.fixtures.find((match) => match.homeTeamId === c.selectedTeamId || match.awayTeamId === c.selectedTeamId);
        const live = fixture ? advanceRoundClock(session, session.kickoffs[fixture.id]) : session;
        set({ lineup, live, liveCompetition: competition, screen: 'match', paused: false, commands: [], error: null, message: null });
        autoSave();
      } catch (error) { fail(error); }
    },
    tickMatch: () => {
      const { live, league, paused, selectedTeamId, liveCompetition } = get();
      if (!live || !league || paused) return;
      try {
        const next = stepRound(live);
        const before = managedRoundMatch(live, selectedTeamId)?.minute;
        const minute = managedRoundMatch(next, selectedTeamId)?.minute;
        const interval = before === 44 && minute === 45 || before === 104 && minute === 105;
        if (next.clock >= roundEndClock(next)) commitCareer(finishCareerEvent(careerOf(get()), liveCompetition, next), liveCompetition, next.round);
        else { set({ live: next, paused: interval }); autoSave(); }
      } catch (error) { set({ paused: true }); fail(error); }
    },
    finishMatchNow: () => {
      const { live, league } = get();
      if (!live || !league) return;
      try {
        const finished = completeRoundSession(live);
        commitCareer(finishCareerEvent(careerOf(get()), get().liveCompetition, finished), get().liveCompetition, finished.round);
      } catch (error) { fail(error); }
    },
    togglePause: () => { if (get().live) set({ paused: !get().paused }); },
    setSpeed: (speed) => { if ([1, 2, 4, 8].includes(speed)) set({ speed }); },
    changeStyle: (style) => liveCommand((minute) => ({ minute, type: 'style', style })),
    changeMarking: (intensity) => liveCommand((minute) => ({ minute, type: 'marking', intensity })),
    substitute: (outId, inId) => liveCommand((minute) => ({ minute, type: 'substitution', outId, inId, freePositioning: true })),
    changeFormation: (formation) => liveCommand((minute) => ({ minute, type: 'formation', formation })),
    moveOnPitch: (playerId, slot) => liveCommand((minute) => ({ minute, type: 'position', playerId, slot })),
    buy: (id, offer, salary, years) => trade((c) => buyPlayer(c, id, offer, salary, years, get().currentRound), 'Contratação concluída.'),
    savePreset: (name) => trade((c) => saveLineupPreset(c, name), 'Escalação salva. Você poderá reaplicá-la com reposição automática dos desfalques.'),
    loadPreset: (name) => trade((c) => loadLineupPreset(c, name), 'Escalação aplicada. Confira condição física e substituições de desfalques.'),
    watchPlayer: (id) => trade((c) => toggleWatchPlayer(c, id), 'Lista de observação atualizada.'),
    borrow: (id) => trade((c) => borrowPlayer(c, id, get().currentRound), 'Empréstimo concluído até o fim da temporada.'),
    counter: (id, amount) => trade((c) => counterOffer(c, id, amount, get().currentRound), 'Resposta do comprador disponível na proposta e nas notícias.'),
    sell: (id) => trade((c) => sellPlayer(c, id, get().currentRound), 'Venda concluída. Revise sua escalação.'),
    renew: (id, terms) => {
      try {
        ensureIdle();
        const result = negotiateRenewal(careerOf(get()), id, terms);
        set({ ...result.career, error: null, message: result.message });
        autoSave();
      } catch (error) { fail(error); }
    },
    fine: (id) => {
      try {
        ensureIdle();
        const career = finePlayer(careerOf(get()), id, get().currentRound);
        set({ ...career, error: null, message: 'Multa disciplinar creditada no caixa do clube.' });
        autoSave();
      } catch (error) { fail(error); }
    },
    respondOffer: (id, accept) => trade((c) => respondToOffer(c, id, accept, get().currentRound), accept ? 'Proposta aceita. Jogador transferido.' : 'Proposta recusada.'),
    assessYouth: (id) => trade((c) => assessProspect(c, id, get().currentRound), 'Avaliação concluída.'),
    promoteYouth: (id) => trade((c) => promoteProspect(c, id, get().currentRound), 'Jovem promovido ao elenco profissional.'),
    releaseYouth: (id) => trade((c) => releaseProspect(c, id), 'Jovem dispensado desta seleção da base.'),
    acceptJob: (id, salary) => {
      try {
        ensureIdle(false);
        const next = resolveBackgroundCup(takeJob(careerOf(get()), id, salary));
        set({ ...next, currentRound: Math.min(next.league.schedule.length, completedRounds(next) + 1), screen: 'dashboard', lastRound: null, lastCupRound: null, lastCompetition: 'league', error: null, message: 'Novo trabalho iniciado. Confira o elenco e a meta da diretoria.' }); autoSave();
      } catch (error) { fail(error); }
    },
    renameCoach: (name) => updateCareer((career) => nameCoach(career, name), 'Nome atualizado.', false),
    coachBet: (matchId, response, stake) => updateCareer((career) => respondBet(career, matchId, response, stake),
      response === 'reported' ? 'Abordagem denunciada.' : response === 'declined' ? 'Abordagem recusada.' : 'Aposta fictícia registrada.'),
    coachWeek: () => {
      try {
        ensureIdle(false);
        const previous = careerOf(get());
        if (seasonComplete(previous)) { get().navigate('awards'); return; }
        if (needsSeasonSponsor(previous)) throw new Error(seasonSponsorMessage);
        const next = advanceCoachWeek(previous);
        const round = next.league.schedule.find((stage) => stage.matches.some((match) => match.status !== 'finished'))?.round ?? next.league.schedule.length;
        const renewed = previous.league.teams[0].countryId === 'ESP' && previous.league.phases?.year !== next.league.phases?.year;
        set({ ...next, ...(renewed ? { lastRound: null } : {}), currentRound: round, screen: seasonComplete(next) ? 'awards' : 'coach', error: null,
          message: next.season !== previous.season ? 'Nova temporada iniciada.' : 'Uma semana avançou.' });
        autoSave();
      } catch (error) { fail(error); }
    },
    sponsor: (id, terminate) => updateCareer((career) => signSponsor(career, id, terminate), 'Contrato de patrocínio registrado.'),
    scoutYouthMarket: (id) => updateCareer((career) => scoutYouth(career, id, get().currentRound), 'Relatório atualizado.'),
    offerYouthMarket: (id, fee) => {
      try {
        ensureIdle();
        const result = offerYouth(careerOf(get()), id, fee, get().currentRound);
        set({ ...result.career, error: null, message: result.message });
        autoSave();
      } catch (error) { fail(error); }
    },
    beginNextSeason: () => {
      try {
        ensureIdle(false);
        const previous = careerOf(get());
        const unemployed = previous.systems.board.status === 'dismissed';
        const next = nextSeason(previous, unemployed);
        set({ ...refreshOffers(next, 1), currentRound: 1, lastRound: null, lastCupRound: null, lastCompetition: 'league', screen: unemployed ? 'coach' : 'dashboard', error: null, message: 'Nova temporada iniciada. Confira contratos, elenco, base e calendário.' });
        autoSave();
      } catch (error) { fail(error); }
    },
    saveGame: (slot = 0) => {
      const operation = ++latestSave;
      const saved = () => { if (operation === latestSave) set({ saveStatus: slot ? `Salvo no slot ${slot}` : 'Salvo automaticamente' }); };
      const failed = (error: unknown) => {
        if (operation !== latestSave) return;
        const reason = error instanceof Error ? error.message : 'Falha no armazenamento.';
        set({ saveStatus: 'Falha ao salvar', error: `Não foi possível confirmar o save. ${reason}` });
      };
      try {
        if (![0, 1, 2, 3].includes(slot)) throw new Error('Slot inválido.');
        const state = get();
        const progress = saveProgress(state);
        const club = state.league?.teams.find((item) => item.id === state.selectedTeamId);
        const summary = state.settings && club ? { teamName: club.name, leagueName: state.league!.name, season: state.season } : undefined;
        let stored: string;
        if (state.live && progress) {
          if (!liveBase || liveBase.fixtures !== state.live.fixtures || liveBase.league !== state.league || liveBase.systems !== state.systems) {
            const raw = encodeSave(saveData(state, null));
            liveBase = { fixtures: state.live.fixtures, league: state.league, systems: state.systems, data: decodeSave(raw),
              serialized: encodeStoredSave(raw, !!state.settings), bytes: new TextEncoder().encode(raw).byteLength };
          }
          validateSaveProgress(liveBase.data.career, progress);
          const previous = liveBase.checkpoint;
          const checkpoint = previous && previous.session.clock <= state.live.clock
            && previous.commands.every((command, index) => command === progress.commands[index]) ? previous : undefined;
          const session = replay({ ...liveBase.data, progress }, checkpoint)!;
          stored = encodeStoredLiveSave(liveBase.serialized, liveBase.bytes, progress);
          liveBase.checkpoint = { session, commands: progress.commands };
        } else {
          liveBase = undefined;
          const raw = encodeSave(saveData(state, null));
          decodeSave(raw);
          stored = encodeStoredSave(raw, !!state.settings);
        }
        const writing = writeSlot(slot, stored, summary);
        if (writing) {
          set({ saveStatus: 'Salvando…' });
          void writing.then(saved, failed);
        }
        else saved();
      } catch (error) { failed(error); }
    },
    loadGame: (slot = 0) => {
      try {
        ensureIdle(false);
        const raw = readSlot(slot);
        if (!raw) throw new Error('Nenhum save neste slot.');
        const data = readSlotData(slot, raw);
        if (typeof data === 'string') restore(decodeStoredSave(data));
        else {
          const previous = get().league;
          set({ isAdvancing: true });
          void data.then((value) => {
            if (get().league !== previous || !get().isAdvancing) return;
            set({ isAdvancing: false });
            restore(decodeStoredSave(value));
          }).catch((error) => { if (get().league === previous) { set({ isAdvancing: false }); fail(error); } });
        }
      } catch (error) { fail(error); }
    },
    deleteGame: async (slot) => {
      if (get().live || get().isAdvancing) return;
      set({ isAdvancing: true, error: null });
      try {
        await deleteSlot(slot);
        const saveStatus = slot === 0 ? 'Save automático excluído' : `Slot ${slot} excluído`;
        set({ saveStatus, isAdvancing: false });
      } catch (error) {
        set({ saveStatus: 'Falha ao excluir', isAdvancing: false });
        fail(error);
      }
    },
    exportGame: () => {
      try {
        const s = get();
        const raw = encodeSave(saveData(s, saveProgress(s)));
        if (new TextEncoder().encode(raw).byteLength > maxSaveBytes) throw new Error('Arquivo de save muito grande.');
        replay(decodeSave(raw));
        return raw;
      } catch (error) { fail(error); return null; }
    },
    importGame: (raw) => { try { restore(raw); autoSave(); } catch (error) { fail(error); } },
  };
});
