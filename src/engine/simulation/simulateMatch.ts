import type { Lineup, Match, MatchEvent, MatchScore, MatchStatistics, TeamMatchStatistics } from '../models/Match.ts';
import type { Player, PlayerPosition } from '../models/Player.ts';
import type { Team } from '../models/Team.ts';
import type { Formation, MarkingIntensity, PlayingStyle } from '../models/Tactic.ts';
import { createRng, pick } from '../generators/random.ts';
import type { Rng } from '../generators/random.ts';
import { simulationConfig, usesPositionCompatibility } from './config.ts';
import type { SimulationConfig } from './config.ts';
import { matchFatigue, playerTrait, traitStrength } from '../models/personality.ts';
import { formationSlots, formations, lineupSlotIds, minimumCostAssignment, placementScore } from '../league/lineup.ts';
import { positionCompatibility, positionFit } from '../models/positionCompatibility.ts';

export interface MatchTeam extends Team {
  lineup: Lineup;
}

export interface MatchResult extends Match {
  status: 'finished';
  homeLineup: Lineup;
  awayLineup: Lineup;
  score: MatchScore;
  statistics: MatchStatistics;
}

type Unit = 'defense' | 'midfield' | 'attack';
interface Side {
  naturalPositions: Record<string, PlayerPosition>;
  freePositioning: boolean;
  slotIds: (string | null)[];
  team: MatchTeam;
  active: Player[];
  bench: Player[];
  denominators: Record<Unit, number>;
  goalkeeping: Record<string, { minutes: number; conceded: number; saves?: number }>;
  yellows: Record<string, number>;
  substitutions: number;
  possessionMinutes: number;
  goals: number;
  stats: TeamMatchStatistics;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round = (value: number, decimals: number) => Number(value.toFixed(decimals));

function prepare(team: MatchTeam, config: SimulationConfig): Side {
  const { starterIds, substituteIds, tactic } = team.lineup;
  const ids = [...starterIds, ...substituteIds];
  const squad = new Map(team.squad.map((player) => [player.id, player]));
  const formation = tactic.formation.split('-').map(Number);
  const freePositioning = usesPositionCompatibility(config);
  if (starterIds.length !== config.starters || new Set(ids).size !== ids.length
    || squad.size !== team.squad.length || ids.some((id) => !squad.has(id) || squad.get(id)!.injury !== null || squad.get(id)!.discipline.suspendedMatches > 0)
    || Object.entries(team.lineup.positions ?? {}).some(([id, position]) => !starterIds.includes(id)
      || (freePositioning ? !Object.hasOwn(config.roles, position) : squad.get(id)?.primaryPosition !== position && squad.get(id)?.secondaryPosition !== position))
    || formation.some((count) => !Number.isInteger(count) || count <= 0)
    || formation.reduce((sum, count) => sum + count, 0) !== config.outfieldPlayers) {
    throw new Error('Escalação inválida: use 11 titulares disponíveis, IDs únicos e formação com 10 jogadores de linha.');
  }
  const slots = lineupSlotIds(team.lineup, team.squad);
  if (freePositioning && team.lineup.positions && slots.includes(null)) throw new Error('A escalação não corresponde à formação.');
  const active = starterIds.map((id) => {
    const player = squad.get(id)!;
    return { ...player, ...(freePositioning ? { trait: playerTrait(player) } : {}), primaryPosition: team.lineup.positions?.[id] ?? player.primaryPosition };
  });
  if (active.filter((player) => player.primaryPosition === 'GK').length !== 1) {
    throw new Error('A escalação deve ter exatamente um goleiro titular.');
  }
  const denominators = roleWeights(active.map((player) => player.primaryPosition), config);
  return {
    naturalPositions: Object.fromEntries(team.squad.map((p) => [p.id, p.primaryPosition])),
    freePositioning, slotIds: slots.includes(null) ? [...starterIds] : slots,
    team, active, bench: substituteIds.map((id) => squad.get(id)!), denominators, goalkeeping: {},
    yellows: {}, substitutions: 0, possessionMinutes: 0, goals: 0,
    stats: { possession: 0, shots: 0, shotsOnTarget: 0, corners: 0, xG: 0 },
  };
}

function roleWeights(positions: PlayerPosition[], config: SimulationConfig) {
  const denominators = { defense: 0, midfield: 0, attack: 0 };
  for (const position of positions) {
    for (const unit of ['defense', 'midfield', 'attack'] as const) {
      denominators[unit] += config.roles[position][unit];
    }
  }
  return denominators;
}

const positionalFactor = (side: Side, player: Player) => positionCompatibility[side.naturalPositions[player.id]][player.primaryPosition] / 100;
const naturalPlayer = (side: Side, player: Player) => ({ ...player, primaryPosition: side.naturalPositions[player.id] });
const putInRole = (player: Player, position: PlayerPosition) => ({ ...player, trait: playerTrait(player), primaryPosition: position });
const keeperRecord = (side: Side, id: string) => side.goalkeeping[id] ??= { minutes: 0, conceded: 0 };

type StrengthWeights = { base: number; positional: number; trait: number }[];
const matchWeights = new WeakMap<Side, { active: Player[]; units: Partial<Record<Unit, StrengthWeights>> }>();

function strengthWeights(side: Side, unit: Unit, config: SimulationConfig): StrengthWeights {
  const leader = config.personality !== false && side.active.some((player) => playerTrait(player) === 'leader');
  return side.active.map((player) => {
    const a = player.attributes;
    const value = unit === 'defense' ? a.defense
      : unit === 'attack' ? a.attack * config.attackAttributes.attack + a.passing * config.attackAttributes.passing
        : a.midfield * config.midfieldAttributes.midfield + a.passing * config.midfieldAttributes.passing;
    const morale = 1 + (player.morale - config.neutralMorale) * config.moraleEffect * (leader && player.morale < config.neutralMorale ? .5 : 1);
    const versatile = playerTrait(player) === 'versatile';
    const positional = side.freePositioning ? positionalFactor(side, player)
      : config.personality === false ? 1 : side.naturalPositions[player.id] === player.primaryPosition ? versatile ? .98 : 1 : versatile ? .98 : .9;
    return { base: value * config.roles[player.primaryPosition][unit] * morale, positional,
      trait: config.personality === false ? 1 : traitStrength(player, unit, side.team.lineup.tactic.style) };
  });
}

function strength(side: Side, unit: Unit, config: SimulationConfig): number {
  let cached = matchWeights.get(side);
  if (cached?.active !== side.active) {
    cached = { active: side.active, units: {} };
    matchWeights.set(side, cached);
  }
  const weights = cached.units[unit] ??= strengthWeights(side, unit, config);
  let total = 0;
  for (const [index, { base, positional, trait }] of weights.entries()) {
    const fitness = 1 + (side.active[index].fitness - config.neutralFitness) * config.fitnessEffect;
    total += base * fitness * positional * trait;
  }
  const lines = side.team.lineup.tactic.formation.split('-').map(Number);
  const count = unit === 'defense' ? lines[0] : unit === 'attack' ? lines[lines.length - 1]
    : lines.slice(1, -1).reduce((sum, value) => sum + value, 0);
  const f = config.formation;
  const baseline = unit === 'defense' ? f.baselineDefense : unit === 'attack' ? f.baselineAttack : f.baselineMidfield;
  const effect = unit === 'defense' ? f.defenseEffect : unit === 'attack' ? f.attackEffect : f.midfieldEffect;
  const marking = unit === 'defense' ? config.marking[side.team.lineup.tactic.markingIntensity].defense : 1;
  return Math.max(config.strengthFloor, total / Math.max(config.strengthFloor, side.denominators[unit]) * (1 + (count - baseline) * effect) * marking);
}

function coverGoal(side: Side): void {
  if (side.slotIds[0] || !side.active.length) return;
  const best = [...side.active].sort((a, b) => placementScore(naturalPlayer(side, b), 'GK') - placementScore(naturalPlayer(side, a), 'GK')
    || a.id.localeCompare(b.id))[0];
  side.slotIds[side.slotIds.indexOf(best.id)] = null;
  side.slotIds[0] = best.id;
  side.active = side.active.map((p) => p.id === best.id ? putInRole(naturalPlayer(side, p), 'GK') : p);
}

function removeFromPlay(side: Side, player: Player): number {
  const slot = side.slotIds.indexOf(player.id);
  side.slotIds[slot] = null;
  side.active = side.active.filter((candidate) => candidate.id !== player.id);
  return slot;
}

function disciplinaryEvents(side: Side, minute: number, rng: Rng, events: MatchEvent[], config: SimulationConfig): void {
  if (!side.active.length) return;
  const base = { minute, teamId: side.team.id };
  const intensity = config.marking[side.team.lineup.tactic.markingIntensity].cards;
  const draw = rng();
  if (draw < config.redProbability * intensity) {
    const player = pick(rng, side.active);
    events.push({ ...base, type: 'card', card: 'red', playerId: player.id });
    removeFromPlay(side, player);
  } else if (draw < (config.redProbability + config.yellowProbability) * intensity) {
    const player = pick(rng, side.active);
    const count = (side.yellows[player.id] ?? 0) + 1;
    side.yellows[player.id] = count;
    events.push({ ...base, type: 'card', card: 'yellow', playerId: player.id });
    if (count >= config.yellowsForRed) {
      events.push({ ...base, type: 'card', card: 'red', playerId: player.id });
      removeFromPlay(side, player);
    }
  }
  if (side.active.length && rng() < config.injuryProbability) {
    const player = pick(rng, side.active);
    events.push({ ...base, type: 'injury', playerId: player.id, description: 'Lesão durante a partida' });
    const slot = removeFromPlay(side, player);
    const replacement = side.freePositioning
      ? [...side.bench].sort((a, b) => placementScore(b, player.primaryPosition, .65 + b.fitness * .0035)
        - placementScore(a, player.primaryPosition, .65 + a.fitness * .0035) || a.id.localeCompare(b.id))[0]
      : side.bench.find((candidate) => candidate.primaryPosition === player.primaryPosition);
    if (replacement && side.substitutions < config.maxSubstitutions) {
      side.active.push(side.freePositioning ? putInRole(replacement, player.primaryPosition) : { ...replacement });
      side.slotIds[slot] = replacement.id;
      side.bench = side.bench.filter((candidate) => candidate.id !== replacement.id);
      side.substitutions++;
      events.push({ ...base, type: 'substitution', playerOutId: player.id, playerInId: replacement.id });
    }
  }
  if (side.freePositioning) coverGoal(side);
}

function goalAssist(attacking: Side, shooter: Player, config: SimulationConfig, seed: number): string | null {
  // Use an independent sample so assists do not change the result of the match.
  const rng = createRng((seed ^ 0xa55157) >>> 0);
  if (rng() >= .7) return null;
  const candidates = attacking.active.filter((p) => p.id !== shooter.id && p.primaryPosition !== 'GK');
  const weights = candidates.map((p) => p.attributes.passing * config.roles[p.primaryPosition].midfield
    * (attacking.freePositioning ? positionalFactor(attacking, p) : 1));
  let draw = rng() * weights.reduce((sum, value) => sum + value, 0);
  return candidates.find((_, index) => (draw -= weights[index]) < 0)?.id ?? null;
}

function shoot(attacking: Side, defending: Side, home: boolean, minute: number, rng: Rng, events: MatchEvent[], commentary: NonNullable<Match['commentary']>, config: SimulationConfig, assistSeed: number): void {
  const shooters = attacking.active.filter((player) => config.roles[player.primaryPosition].shooter > 0);
  if (!shooters.length) return;
  const advantage = home ? config.homeAdvantage : -config.homeAdvantage;
  const defenseStrength = strength(defending, 'defense', config);
  const difference = strength(attacking, 'attack', config) - defenseStrength + advantage;
  const attackStyle = config.styles[attacking.team.lineup.tactic.style];
  const defenseStyle = config.styles[defending.team.lineup.tactic.style];
  const shotChance = clamp(config.shotProbability * Math.exp(difference * config.shotSensitivity)
    * attackStyle.attack * defenseStyle.exposure, config.shotMin, config.shotMax);
  if (rng() >= shotChance) return;
  const weights = shooters.map((player) => config.roles[player.primaryPosition].shooter * player.attributes.finishing
    * (attacking.freePositioning ? positionalFactor(attacking, player) : 1));
  let draw = rng() * weights.reduce((sum, weight) => sum + weight, 0);
  let shooter = shooters[shooters.length - 1];
  for (let index = 0; index < shooters.length; index++) {
    draw -= weights[index];
    if (draw < 0) { shooter = shooters[index]; break; }
  }
  const keeper = defending.active.find((player) => player.primaryPosition === 'GK');
  const keeperSkill = defending.freePositioning ? keeper
    ? defending.naturalPositions[keeper.id] === 'GK' ? keeper.attributes.goalkeeping : positionFit(naturalPlayer(defending, keeper), 'GK').effective
    : config.strengthFloor
    : keeper?.attributes.goalkeeping ?? Math.max(config.strengthFloor, ...defending.active.map((player) => player.attributes.goalkeeping));
  const finishing = Math.min(99, shooter.attributes.finishing + (config.personality !== false && playerTrait(shooter) === 'finisher' ? 4 : 0))
    * (attacking.freePositioning ? positionalFactor(attacking, shooter) : 1);
  const lowKeeperSkill = defending.freePositioning ? Math.max(0, config.keeperLowSkillThreshold - keeperSkill) * config.keeperLowSkillSensitivity : 0;
  const targetChance = clamp(config.onTargetProbability * Math.exp(
    (finishing - defenseStrength + advantage) * config.onTargetSensitivity,
  ), config.onTargetMin, config.onTargetMax);
  const goalChance = clamp(config.goalOnTargetProbability * Math.exp(
    (finishing - keeperSkill + advantage) * config.keeperSensitivity + lowKeeperSkill,
  ), config.goalMin, config.goalMax);
  attacking.stats.shots++;
  // xG é a probabilidade do gol antes de sortear o resultado da finalização.
  attacking.stats.xG += targetChance * goalChance;
  const chance = targetChance * goalChance >= .16;
  const base = { minute, teamId: attacking.team.id, playerId: shooter.id, playerName: shooter.name };
  if (rng() < targetChance) {
    attacking.stats.shotsOnTarget++;
    if (rng() < goalChance) {
      attacking.goals++;
      if (keeper) keeperRecord(defending, keeper.id).conceded++;
      events.push({ ...base, type: 'goal', assistPlayerId: goalAssist(attacking, shooter, config, assistSeed) });
    } else {
      if (!config.compact) commentary.push({ ...base, kind: 'save', keeperId: keeper?.id, text: `${chance ? 'Grande chance! ' : ''}${shooter.name} finaliza e ${keeper?.name ?? 'o goleiro improvisado'} defende.` });
      else if (keeper) { const record = keeperRecord(defending, keeper.id); record.saves = (record.saves ?? 0) + 1; }
      if (rng() < config.cornerAfterSave) attacking.stats.corners++;
    }
  } else {
    if (!config.compact) commentary.push({ ...base, kind: chance ? 'chance' : 'miss', text: `${chance ? 'Chance clara! ' : ''}${shooter.name} finaliza para fora.` });
    if (rng() < config.cornerAfterMiss) attacking.stats.corners++;
  }
}

export interface MatchSession {
  commentary: NonNullable<Match['commentary']>;
  id: string;
  minute: number;
  rngState: number;
  home: Side;
  away: Side;
  events: MatchEvent[];
  styleChanges: NonNullable<Match['styleChanges']>;
  initialHomeLineup: Lineup;
  initialAwayLineup: Lineup;
  config: SimulationConfig;
}

export function startMatch(home: MatchTeam, away: MatchTeam, seed: number, config: SimulationConfig = simulationConfig): MatchSession {
  if (home.id === away.id) throw new Error('Os times devem ter IDs distintos.');
  createRng(seed);
  return {
    id: `match-${home.id}-${away.id}-${seed}`, minute: 0, rngState: seed, commentary: [],
    home: prepare(config.compact ? home : structuredClone(home), config), away: prepare(config.compact ? away : structuredClone(away), config), events: [], styleChanges: [],
    initialHomeLineup: structuredClone(home.lineup), initialAwayLineup: structuredClone(away.lineup), config: structuredClone(config),
  };
}

function tick(session: MatchSession): void {
    const { home: h, away: a, events, config } = session;
    if (session.minute >= config.minutes) return;
    const minute = ++session.minute;
    for (const side of [h, a]) {
      const keeper = side.active.find((player) => player.primaryPosition === 'GK');
      if (keeper) keeperRecord(side, keeper.id).minutes++;
    }
    if (config.personality !== false) for (const side of [h, a]) for (const player of side.active) player.fitness = Math.max(0, player.fitness - matchFatigue(player, 1));
    const generator = createRng(session.rngState);
    const rng = () => { session.rngState = (session.rngState + 0x6d2b79f5) >>> 0; return generator(); };
    disciplinaryEvents(h, minute, rng, events, config);
    disciplinaryEvents(a, minute, rng, events, config);
    const midfieldDifference = strength(h, 'midfield', config) * config.styles[h.team.lineup.tactic.style].midfield
      - strength(a, 'midfield', config) * config.styles[a.team.lineup.tactic.style].midfield + config.homeAdvantage;
    const homePossession = 1 / (1 + Math.exp(-midfieldDifference * config.possessionSensitivity));
    const hasBall = rng() < homePossession;
    const attacking = hasBall ? h : a;
    attacking.possessionMinutes++;
    shoot(attacking, hasBall ? a : h, hasBall, minute, rng, events, session.commentary, config, session.rngState);
    if (!config.compact && minute % 10 === 0) for (const side of [h, a]) {
      const shots = session.commentary.filter((e) => e.teamId === side.team.id && e.minute > minute - 10 && e.kind !== 'pressure').length
        + events.filter((e) => e.type === 'goal' && e.teamId === side.team.id && e.minute > minute - 10).length;
      if (shots >= 3) session.commentary.push({ minute, teamId: side.team.id, kind: 'pressure', text: `${side.team.name} pressiona: ${shots} finalizações nos últimos dez minutos.` });
    }
}

/** Um passo puro e serializável; nenhuma decisão sorteia novamente minutos passados. */
export function stepMatch(session: MatchSession): MatchSession {
  return advanceMatch(session, session.minute + 1);
}

export function advanceMatch(session: MatchSession, minute: number): MatchSession {
  const target = Math.min(minute, session.config.minutes);
  if (target <= session.minute) return session;
  const next = structuredClone(session);
  while (next.minute < target) tick(next);
  return next;
}

export function finishMatch(session: MatchSession): MatchSession {
  return advanceMatch(session, session.config.minutes);
}

export function liveMatchStatistics(session: MatchSession): MatchStatistics {
  const { home, away, config, minute } = session;
  const possession = minute ? round(home.possessionMinutes / minute * 100, config.possessionDecimals) : 50;
  return {
    home: { ...home.stats, possession, xG: round(home.stats.xG, config.xGDecimals) },
    away: { ...away.stats, possession: round(100 - possession, config.possessionDecimals), xG: round(away.stats.xG, config.xGDecimals) },
  };
}

export function matchSnapshot(session: MatchSession): Match {
  const { home: h, away: a, config } = session;
  const used = config.compact ? new Set(session.events.flatMap((event) => event.type === 'substitution' ? [event.playerInId] : [])) : undefined;
  const lineup = (source: Lineup) => {
    const result = structuredClone(source);
    if (used) result.substituteIds = result.substituteIds.filter((id) => used.has(id));
    return result;
  };
  return {
    id: session.id, homeTeamId: h.team.id, awayTeamId: a.team.id,
    status: session.minute >= config.minutes ? 'finished' : 'in-progress',
    homeLineup: lineup(session.initialHomeLineup), awayLineup: lineup(session.initialAwayLineup),
    score: { home: h.goals, away: a.goals }, events: structuredClone(session.events),
    ...(session.minute >= config.minutes && (h.freePositioning || a.freePositioning) ? {
      goalkeeping: [h, a].flatMap((side) => Object.entries(side.goalkeeping).map(([playerId, stats]) => ({ playerId, ...stats }))),
    } : {}),
    ...(!config.compact ? { commentary: structuredClone(session.commentary), styleChanges: structuredClone(session.styleChanges) } : {}),
    statistics: liveMatchStatistics(session),
  };
}

export function changeMatchStyle(session: MatchSession, teamId: string, style: PlayingStyle): MatchSession {
  if (session.minute >= session.config.minutes) throw new Error('A partida já terminou.');
  if (!['defensive', 'balanced', 'attacking'].includes(style)) throw new Error('Postura inválida.');
  const next = structuredClone(session);
  const side = next.home.team.id === teamId ? next.home : next.away.team.id === teamId ? next.away : null;
  if (!side) throw new Error('Clube fora da partida.');
  side.team.lineup.tactic.style = style;
  next.styleChanges.push({ minute: session.minute, teamId, style });
  return next;
}

function sideToAdjust(session: MatchSession, teamId: string): Side {
  if (session.minute >= session.config.minutes) throw new Error('A partida já terminou.');
  const side = session.home.team.id === teamId ? session.home : session.away.team.id === teamId ? session.away : null;
  if (!side) throw new Error('Clube fora da partida.');
  return side;
}

export function changeMatchMarking(session: MatchSession, teamId: string, intensity: MarkingIntensity): MatchSession {
  if (!['low', 'medium', 'high'].includes(intensity)) throw new Error('Marcação inválida.');
  const next = structuredClone(session);
  sideToAdjust(next, teamId).team.lineup.tactic.markingIntensity = intensity;
  return next;
}

export function substitutePlayer(session: MatchSession, teamId: string, outId: string, inId: string, enableFreePositioning = false): MatchSession {
  const next = structuredClone(session);
  const side = sideToAdjust(next, teamId);
  const outgoing = side.active.find((p) => p.id === outId);
  const incoming = side.bench.find((p) => p.id === inId);
  if (!outgoing || !incoming) throw new Error('Selecione um jogador em campo e um reserva disponível.');
  if (side.substitutions >= next.config.maxSubstitutions) throw new Error('Limite de cinco substituições atingido.');
  if (enableFreePositioning && !side.freePositioning) {
    side.freePositioning = true;
    side.active = side.active.map((p) => putInRole(naturalPlayer(side, p), p.primaryPosition));
  }
  if (!side.freePositioning && incoming.primaryPosition !== outgoing.primaryPosition && incoming.secondaryPosition !== outgoing.primaryPosition) throw new Error('O reserva não atua nessa posição.');
  const replacement = side.freePositioning ? putInRole(incoming, outgoing.primaryPosition) : { ...incoming, primaryPosition: outgoing.primaryPosition };
  side.active = side.active.map((p) => p.id === outId ? replacement : p);
  side.slotIds[side.slotIds.indexOf(outId)] = inId;
  side.bench = side.bench.filter((p) => p.id !== inId);
  side.substitutions++;
  next.events.push({ type: 'substitution', minute: next.minute, teamId, playerOutId: outId, playerInId: inId });
  return next;
}

function applyFormation(side: Side, formation: Formation, ids: (string | null)[], config: SimulationConfig): void {
  const positions = formationSlots(formation);
  const roles = new Map(ids.flatMap((id, index) => id ? [[id, positions[index]] as const] : []));
  side.freePositioning = true;
  side.team.lineup.tactic.formation = formation;
  side.slotIds = ids;
  side.active = side.active.map((player) => putInRole(naturalPlayer(side, player), roles.get(player.id)!));
  side.denominators = roleWeights(positions, config);
  coverGoal(side);
}

export function moveMatchPlayer(session: MatchSession, teamId: string, playerId: string, slot: number): MatchSession {
  const next = structuredClone(session);
  const side = sideToAdjust(next, teamId);
  const source = side.slotIds.indexOf(playerId);
  if (source < 0 || !Number.isInteger(slot) || slot < 0 || slot >= side.slotIds.length) throw new Error('Selecione um jogador em campo e uma posição válida.');
  if (source === slot) return session;
  const ids = [...side.slotIds];
  [ids[source], ids[slot]] = [ids[slot], ids[source]];
  applyFormation(side, side.team.lineup.tactic.formation, ids, next.config);
  return next;
}

export function changeMatchFormation(session: MatchSession, teamId: string, formation: Formation): MatchSession {
  if (!formations.includes(formation as typeof formations[number])) throw new Error('Formação inválida.');
  const next = structuredClone(session);
  const side = sideToAdjust(next, teamId);
  if (side.team.lineup.tactic.formation === formation) return session;
  const slots = formationSlots(formation);
  const players: (Player | null)[] = side.active.map((player) => naturalPlayer(side, player));
  while (players.length < slots.length) players.push(null);
  const previous = new Map(side.active.map((p) => [p.id, p.primaryPosition]));
  const costs = slots.map((position) => players.map((player) => {
    if (!player) return position === 'GK' && side.active.length ? 10000 : 0;
    const keepRole = previous.get(player.id) === position ? position === 'GK' ? 500 : 12 : 0;
    return -placementScore(player, position, .65 + player.fitness * .0035) - keepRole;
  }));
  const ids = minimumCostAssignment(costs).map((index) => players[index]?.id ?? null);
  applyFormation(side, formation, ids, next.config);
  return next;
}

/** Mesmo motor incremental usado pela interface, executado até o apito final. */
export function simulateMatch(home: MatchTeam, away: MatchTeam, seed: number, config: SimulationConfig = simulationConfig): MatchResult {
  const session = startMatch(home, away, seed, config);
  while (session.minute < config.minutes) tick(session);
  return matchSnapshot(session) as MatchResult;
}
