import { allCups, cupDay, cupGuests, dueCupRound, managedCup } from '../career/cup';
import type { Cup } from '../career/types';
import { allWorldLeagues, arrangeDivisions, worldLeagues, worldTeams } from '../career/world';
import { leagueSeed } from '../career/career';
import type { Career } from '../career/career';
import type { Formation, MarkingIntensity, PlayingStyle } from '../models/Tactic';
import { calculateStandings, generateSchedule } from '../league';
import { autoPickLineup, formationSlots, formations, LineupUnavailableError, maxReserves, selectReserves, validateLineup } from '../league/lineup';
import type { Lineup } from '../models';
import type { Competition } from '../career/progression';
import { createSystems } from '../career/bootstrap';
import { careerConfig } from '../career/config';
import { initialRivalries } from '../career/stories';
import { catalogImageUrl } from '../../data/catalog';
import { editionClubCount, editionDatabaseVersion, isEditionManifest, isLegacyEditionManifest, legacyEditionClubCount,
  legacyEditionDatabaseVersion, maxRegionalClubs } from '../../data/editionCatalog';
import { awardConfig, sponsorAwardKinds } from '../career/awardTypes';
import type { AwardCampaign, AwardSelection } from '../career/awardTypes';
import { configuredLeague } from '../career/international';
import { careerDate, careerSeasonEnd, competitionYear, countries, defaultStartDate, isSpanishLeague, leagueCatalog, leagueDefinition, leagueForSeason,
  legacyLeagueCatalog, playableLeagueCatalog, pyramidFirstYear, pyramidStartDate, regionalLeagueId, seasonDays,
  spanishLeagueDefinition, spanishLeagueIds, spanishReserveId, spanishSeasonOffset, spanishStartDate } from '../career/leagueCatalog';
import { closeLeagueRound } from '../league/phases';
import { initialSpanishReserves, prepareSpanishEligibility } from '../career/spain';
import { pyramidCupDates } from '../career/pyramidCalendar';
import { regionOfState } from '../career/brazil';
import { careerWeek, coachBetId, coachBetPayout, coachBetSeason, coachOf, coachSalaryExpense } from '../career/coach';

export type MatchCommand = { minute: number } & (
  { type: 'style'; style: PlayingStyle }
  | { type: 'marking'; intensity: MarkingIntensity }
  | { type: 'substitution'; outId: string; inId: string; freePositioning?: true }
  | { type: 'formation'; formation: Formation }
  | { type: 'position'; playerId: string; slot: number }
);
export interface SaveData {
  career: Career;
  progress: { minute: number; clock?: number; compactRivals?: true; commands: MatchCommand[]; competition?: Competition; lineups?: Record<string, Lineup>; engineVersion?: 1 | 2 | 3 } | null;
  pendingKickoffs?: Record<string, number>;
  lastRound: number | null;
  lastCompetition?: Competition;
  lastCupRound?: number | null;
}

type Check = (value: unknown) => boolean;
const maxLeagueClubs = playableLeagueCatalog.reduce((sum, league) => sum + league.participants, 0);
const maxWorldClubs = maxLeagueClubs + maxRegionalClubs + initialSpanishReserves;
const maxSquadSize = 60;
const maxFreeAgents = 1000;
const maxStateCups = 15;
const maxContinentalCups = 2;
const maxSeasonCompetitions = playableLeagueCatalog.length + 1 + maxStateCups + maxContinentalCups;
const maxSeasons = 1000;
export const maxSaveBytes = 64_000_000;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text: Check = (v) => typeof v === 'string' && v.length <= 1000;
const number: Check = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e15;
const integer: Check = (v) => number(v) && Number.isInteger(v);
const range = (min: number, max: number): Check => (v) => integer(v) && (v as number) >= min && (v as number) <= max;
const bounded = (min: number, max: number): Check => (v) => number(v) && (v as number) >= min && (v as number) <= max;
const bool: Check = (v) => typeof v === 'boolean';
const nullable = (check: Check): Check => (v) => v === null || check(v);
const optional = (check: Check): Check => (v) => v === undefined || check(v);
const list = (check: Check, max = 5000): Check => (v) => Array.isArray(v) && v.length <= max && v.every(check);
const oneOf = (...values: unknown[]): Check => (v) => values.includes(v);
const shape = (fields: Record<string, Check>): Check => {
  const entries = Object.entries(fields);
  return (v) => object(v) && entries.every(([key, check]) => check(v[key]));
};
const position = oneOf('GK', 'CB', 'LB', 'RB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST');
const tactic = shape({ formation: oneOf(...formations), style: oneOf('defensive', 'balanced', 'attacking'), markingIntensity: oneOf('low', 'medium', 'high') });
const lineup = shape({ starterIds: list(text, 11), substituteIds: list(text, 35), tactic,
  positions: (v) => v === undefined || object(v) && Object.entries(v).every(([id, p]) => text(id) && position(p)) });
const attributes = shape(Object.fromEntries(['attack', 'midfield', 'defense', 'goalkeeping', 'speed', 'passing', 'finishing', 'stamina'].map((key) => [key, range(1, 99)])));
const imageUrl: Check = (v) => typeof v === 'string' && text(v) && catalogImageUrl(v) !== null;
const importedImage: Check = (v) => shape({ sourceUrl: nullable(imageUrl), displayUrl: nullable(imageUrl), license: nullable(text) })(v)
  && object(v) && (v.displayUrl === null || typeof v.license === 'string' && v.license.trim().length >= 5);
const provider = oneOf('api-football', 'demo', 'file');
const simulationConfig = shape({ minOverall: range(1, 95), maxOverall: range(1, 95), potentialBonus: range(0, 30), fitness: range(1, 100), morale: range(0, 100), unknownAge: range(16, 50) });
const identity = (facts: Check) => optional(shape({ catalogId: text, provider, facts, observedAt: text, simulatedFields: list(text, 20) }));
const playerIdentity = identity(shape({ externalId: range(0, 1e12), name: text, age: nullable(range(0, 200)), birthDate: nullable(text), nationality: nullable(text), position: nullable(text), number: nullable(range(0, 10000)), image: importedImage }));
const clubIdentity = identity(shape({ externalId: range(0, 1e12), name: text, shortName: nullable(text), country: nullable(text), city: nullable(text), stadium: nullable(text), capacity: nullable(range(0, 1000000)), image: importedImage }));
const player = shape({ id: text, name: text, age: range(16, 60), nationality: text, primaryPosition: position, secondaryPosition: nullable(position), attributes,
  lastDevelopmentYear: optional(range(2027, 3027)),
  trait: optional(oneOf('speedster', 'playmaker', 'finisher', 'versatile', 'leader')), academyClubId: optional(text),
  overall: range(1, 99), fitness: bounded(0, 100), morale: range(0, 100), injury: nullable(shape({ description: text, remainingDays: range(1, 10000) })),
  discipline: shape({ yellowCards: range(0, 100), suspendedMatches: range(0, 100),
    redSuspension: optional(shape({ games: range(2, 5), teamId: text, fined: bool })) }), contract: nullable(shape({ salary: range(0, 1e10), yearsRemaining: range(1, 5) })),
  marketValue: range(0, 1e12), marketPrestige: optional(shape({ season: range(1, 1000), rate: bounded(0, awardConfig.maxPrestige) })),
  currentTeamId: nullable(text), potential: optional(range(1, 99)), identity: playerIdentity });
const country = oneOf(...Object.keys(countries));
const team = shape({ id: text, name: text, city: text, state: optional(text), region: optional(text), division: range(0, 4), squad: list(player, maxSquadSize), budget: number, payroll: number, reputation: range(0, 100), countryId: optional(country), leagueId: optional(text),
  parentClubId: optional(text), latitude: optional(bounded(-90, 90)), longitude: optional(bounded(-180, 180)),
  profile: optional(oneOf('academy', 'traditional', 'community')),
  stadium: shape({ capacity: range(1, 1000000), ticketPrice: range(0, 100000) }), defaultTactic: tactic, identity: clubIdentity });
const event: Check = (v) => object(v) && range(0, 120)(v.minute) && text(v.teamId) && (
  v.type === 'goal' && text(v.playerId) && nullable(text)(v.assistPlayerId) && (v.playerName === undefined || text(v.playerName))
  || v.type === 'card' && text(v.playerId) && oneOf('yellow', 'red')(v.card)
  || v.type === 'injury' && text(v.playerId) && text(v.description)
  || v.type === 'substitution' && text(v.playerOutId) && text(v.playerInId));
const stats = shape({ possession: number, shots: range(0, 1000), shotsOnTarget: range(0, 1000), corners: range(0, 1000), xG: number });
const kickoff = range(0, 1439);
const match = shape({ id: text, homeTeamId: text, awayTeamId: text, kickoffMinute: optional(kickoff), status: oneOf('scheduled', 'finished'), homeLineup: nullable(lineup), awayLineup: nullable(lineup),
  extraTime: optional(oneOf(true)),
  goalkeeping: optional(list(shape({ playerId: text, minutes: range(0, 120), conceded: range(0, 120), saves: optional(range(0, 120)) }), 32)),
  commentary: optional(list(shape({ minute: range(1, 120), teamId: text, playerId: optional(text), playerName: optional(text), keeperId: optional(text), kind: oneOf('save', 'miss', 'chance', 'pressure'), text }), 400)),
  managedCoach: optional(shape({ teamId: text, name: text })),
  score: nullable(shape({ home: range(0, 1000), away: range(0, 1000) })), events: list(event, 1000), statistics: nullable(shape({ home: stats, away: stats })),
  penalties: optional(shape({ home: range(0, 1000), away: range(0, 1000) })), winnerTeamId: optional(text), forfeitTeamIds: optional(list(text, 2)),
  styleChanges: optional(list(shape({ minute: range(0, 119), teamId: text, style: oneOf('defensive', 'balanced', 'attacking') }), 1000)) });
const standing = shape({ teamId: text, played: integer, wins: integer, draws: integer, losses: integer, goalsFor: integer, goalsAgainst: integer, goalDifference: integer,
  points: integer, position: integer, qualified: bool, relegated: bool });
const league = shape({ id: text, name: text, competitionId: optional(text), teams: list(team, 160), schedule: list(shape({ round: range(1, 100), day: optional(range(-366, 730)), matches: list(match, 48) }), 100), standings: list(standing, 160),
  rules: shape({ promotionSpots: range(0, 6), qualificationSpots: range(0, 10), relegationSpots: range(0, 10), tiebreaks: optional(list(oneOf('wins', 'goalDifference', 'goalsFor'), 3)),
    tableTiebreak: optional(oneOf('head-to-head-points', 'head-to-head-goals', 'cards', 'rfef')) }) });
const command: Check = (v) => object(v) && range(0, 119)(v.minute) && (v.type === 'style' && oneOf('defensive', 'balanced', 'attacking')(v.style)
  || v.type === 'marking' && oneOf('low', 'medium', 'high')(v.intensity)
  || v.type === 'substitution' && text(v.outId) && text(v.inId) && (v.freePositioning === undefined || v.freePositioning === true)
  || v.type === 'formation' && oneOf(...formations)(v.formation) || v.type === 'position' && text(v.playerId) && range(0, 10)(v.slot));
const sourceSeason = { name: text, year: range(1900, 2200) };
const sourceCommon: Record<string, Check> = { id: text, snapshotId: text, createdAt: text, simulation: simulationConfig };
const classicSource = shape({ ...sourceCommon, providers: list(provider, 2),
  seasons: list(shape({ ...sourceSeason, division: oneOf(1, 2) }), 2), importedClubs: range(1, 40), fictionalClubs: range(0, 59) });
const editionSource = shape({ ...sourceCommon, edition: (value) => isEditionManifest(value) || isLegacyEditionManifest(value), providers: list(provider, 3),
  seasons: list(shape({ ...sourceSeason, leagueId: text, division: range(1, 4) }), leagueCatalog.length),
  importedClubs: range(legacyEditionClubCount, editionClubCount + maxRegionalClubs), fictionalClubs: oneOf(0, maxLeagueClubs - editionClubCount + initialSpanishReserves) });
const careerSource: Check = (value) => object(value) && (value.edition === undefined ? classicSource(value) : editionSource(value));
const career = shape({ league, otherLeague: league, extraLeague: optional(league), selectedTeamId: text, seed: range(0, 0xffff_ffff), season: range(1, 1000), lineup: nullable(lineup),
  additionalLeagues: optional(list(league, playableLeagueCatalog.length)),
  settings: optional(shape({ activeLeagueIds: list(oneOf(...playableLeagueCatalog.map((item) => item.id)), playableLeagueCatalog.length),
    startDate: oneOf(defaultStartDate, pyramidStartDate, spanishStartDate), databaseVersion: oneOf(1, legacyEditionDatabaseVersion, editionDatabaseVersion),
    day: range(0, 365), pyramidVersion: optional(oneOf(1, 2)), spainYear: optional(range(pyramidFirstYear, pyramidFirstYear + 1000)) })),
  source: optional(careerSource),
  finances: list(shape({ teamId: optional(text), coachPaymentId: optional(text), season: integer, round: integer, description: text, amount: number, balance: number }), 300000),
  history: list(shape({ teamId: optional(text), teamName: optional(text), cupChampion: optional(text), edition: optional(text), season: integer, division: range(0, 4), position: integer, points: integer, champion: text, topScorer: text, promoted: list(text, 6), relegated: list(text, 10) }), 2000),
  freeAgents: list(player, maxFreeAgents), news: list(text, 20) });
const competition = oneOf('league', 'cup', 'state', 'continental', 'continental-secondary');
const progressCheck = shape({ minute: range(0, 120), clock: optional(range(0, 1559)), compactRivals: optional(oneOf(true)),
  commands: list(command, 1000), competition: optional(competition), engineVersion: optional(oneOf(1, 2, 3)),
  lineups: optional((v) => object(v) && Object.entries(v).length <= 96 && Object.values(v).every(lineup)) });
const dataCheck = shape({ career,
  pendingKickoffs: optional((v) => object(v) && Object.keys(v).length <= 10000 && Object.entries(v).every(([id, minute]) => text(id) && kickoff(minute))),
  progress: nullable(progressCheck), lastRound: nullable(range(1, 46)), lastCompetition: optional(competition), lastCupRound: optional(nullable(range(1, 6))) });
const cupCheck = shape({ id: text, name: text, status: oneOf('active', 'deferred'), byeTeamIds: list(text, 24), championId: nullable(text),
  weeks: optional(list(range(0, 38), 6)), days: optional(list(range(0, seasonDays - 1), 6)), guestIds: optional(list(text, 4)),
  rounds: list(shape({ round: range(1, 6), name: text, afterRound: range(0, 38), matches: list(match, 28) }), 6) });
const academyCheck = shape({ teamId: nullable(text), season: range(1, 1000), promoted: range(0, 3),
  prospects: list(shape({ player, assessed: bool, status: oneOf('available', 'promoted', 'released') }), 8) });
const awardClubFields = { teamId: text, teamName: text };
const awardPlayerFields = { playerId: text, playerName: text, age: range(16, 60), position, secondary: nullable(position) };
const campaignFields = { ...awardClubFields, ...awardPlayerFields, games: range(1, 200), minutes: range(0, 18000), average: bounded(1, 10),
  goals: range(0, 10000), assists: range(0, 10000), cleanSheets: range(0, 200), goalsConceded: range(0, 10000),
  goalkeeperMinutes: range(0, 18000), saves: range(0, 10000),
  clubs: list(shape({ ...awardClubFields, games: range(1, 200), minutes: range(0, 18000), goals: range(0, 10000), assists: range(0, 10000) }), 68) };
const awardSelection = nullable(shape({ formation: oneOf(...formations), players: list(shape({ ...campaignFields, slot: position }), 11) }));
const competitionAwards = shape({ id: text, season: range(1, 1000), name: text, kind: competition, division: optional(range(1, 4)),
  startYear: optional(integer), groupResults: optional(list(shape({ group: text, champion: shape(awardClubFields), runnerUp: shape(awardClubFields) }), 2)),
  champion: shape(awardClubFields), runnerUp: shape(awardClubFields), promoted: list(shape(awardClubFields), 6), relegated: list(shape(awardClubFields), 10),
  players: list(shape({ kind: oneOf('golden-ball', 'golden-boot', 'breakthrough', 'golden-glove'), winner: shape(campaignFields) }), 4),
  selection: awardSelection, coach: nullable(shape({ ...awardClubFields, name: text, user: bool, position: range(1, 96),
    expected: range(1, 60), games: range(1, 100), pointsRate: bounded(0, 1) })) });
const systemsCheck = shape({
  calendarHistory: optional(list(shape({ season: range(1, 1000), startYear: optional(integer), id: text, name: text, country: optional(country),
    guests: optional(list(shape({ id: text, name: text }), 4)), guaranteedTeamIds: optional(list(text, 96)),
    rounds: list(shape({ day: range(-366, 730), round: range(1, 46), title: text, extraTime: optional(list(range(0, 47), 48)),
      scores: list((entry) => Array.isArray(entry) && [4, 5, 7].includes(entry.length)
        && text(entry[0]) && text(entry[1]) && range(0, 1000)(entry[2]) && range(0, 1000)(entry[3])
        && (entry.length === 4 || entry[4] === entry[0] || entry[4] === entry[1])
        && (entry.length !== 7 || range(0, 1000)(entry[5]) && range(0, 1000)(entry[6]) && entry[5] !== entry[6]), 48) }), 46) }), maxSeasonCompetitions * maxSeasons)),
  competitionAwards: optional(list(competitionAwards, maxSeasonCompetitions * maxSeasons)),
  seasonAwards: optional(list(shape({ season: range(1, 1000), selection: awardSelection, coachedClubs: list(text, maxWorldClubs) }), maxSeasons)),
  awardsContext: optional(shape({ season: range(1, 1000), players: list(shape(awardPlayerFields), maxWorldClubs * maxSquadSize + maxFreeAgents),
    competitionsInProgress: optional(list(text, maxSeasonCompetitions)),
    clubs: list(shape({ ...awardClubFields, strength: bounded(1, 99), reputation: range(0, 100), budget: number, target: range(1, 28) }), maxWorldClubs) })),
  sponsors: optional(list(shape({ teamId: text, sponsorId: oneOf('raiz', 'vertice', 'pulso'), annual: range(1, 1e12),
    start: range(1, 1003), end: range(1, 1003), target: nullable(range(1, 20)),
    awardBonuses: optional(list(shape({ kind: oneOf(...sponsorAwardKinds), rate: bounded(.001, .25) }), sponsorAwardKinds.length)) }), maxWorldClubs)),
  academies: optional(list(academyCheck, maxWorldClubs)),
  youthReports: optional(list(shape({ teamId: text, playerId: text, level: range(1, 3) }), 2400)),
  coach: optional(shape({ name: text, reputation: range(0, 100), integrity: range(0, 100), cash: range(0, 1e12),
    salary: range(0, 1e10), suspendedUntil: range(0, 40000), lastWeek: range(0, 40000),
    stints: list(shape({ teamId: text, season: range(1, 1000), started: range(0, 46), ended: optional(range(0, 46)),
      games: range(0, 60), wins: range(0, 60), draws: range(0, 60), losses: range(0, 60), titles: list(text, 8),
       movement: optional(oneOf('promotion', 'relegation', 'national-qualification', 'national-seat-lost')), exit: optional(oneOf('performance', 'discipline', 'transfer')),
       division: optional(range(0, 4)), endedWeek: optional(range(0, 52000)), contract: optional(shape({ weeklySalary: range(0, 1e10) })) }), 40000),
    incidents: list(shape({ week: range(0, 40000), kind: oneOf('report', 'suspicion', 'investigation', 'sanction'), text }), 300000),
    bets: list(shape({ id: text, matchId: text, label: text, competition: optional(text), selection: oneOf('home', 'draw', 'away'), odds: bounded(1, 20),
      stake: range(100, 5000), week: range(0, 40000), evidence: range(0, 100), status: oneOf('pending', 'won', 'lost'), discovered: bool }), 120000),
    approaches: list(shape({ matchId: text, response: oneOf('declined', 'reported') }), 120000),
    finances: optional(list(shape({ id: text, kind: oneOf('opening', 'salary', 'bet-stake', 'bet-payout'), description: text,
      season: range(1, 1000), week: range(0, 52000), teamId: optional(text), amount: integer, balance: range(0, 1e12) }), 300000)) })),
  renewals: optional(list((v) => object(v) && text(v.teamId) && text(v.playerId)
    && (v.status === 'blocked' && range(2, 52)(v.availableAfterRound) || v.status === 'counter'
      && range(1, 2)(v.attempts) && shape({ years: range(1, 4), salary: range(100, 1e10), bonus: range(0, 1e12) })(v.demand)), 2400)),
  stateCups: optional(list(cupCheck, maxStateCups)), continentalCups: optional(list(cupCheck, maxContinentalCups)),
  savedLineups: optional(list(shape({ teamId: text, name: oneOf('main', 'reserve', 'cup'), lineup }), maxWorldClubs * 3)),
  watchlist: optional(list(shape({ playerId: text, playerName: text, value: range(0, 1e12), clubId: nullable(text) }), 100)),
  loans: optional(list(shape({ id: text, playerId: text, playerName: text, fromId: text, toId: text, season: range(1, 1000), round: range(1, 52), fee: range(0, 1e12), contract: shape({ salary: range(0, 1e10), yearsRemaining: range(1, 5) }), status: oneOf('active', 'returned') }), 50000)),
  rivalries: optional(list(shape({ teamIds: list(text, 2), intensity: range(0, 100), reason: text }), maxWorldClubs * (maxWorldClubs - 1) / 2)),
  milestones: optional(list(shape({ id: text, playerId: text, playerName: text, teamId: text, relatedTeamId: optional(text), season: range(1, 1000), round: range(0, 52), kind: oneOf('debut', 'first-goal', 'title', 'transfer', 'reunion'), text }), 2000000)),
  marketRound: range(0, 52),
  offers: list(shape({ id: text, playerId: text, playerName: text, buyerId: text, amount: range(0, 1e12), season: range(1, 1000), round: range(1, 52), expiresRound: range(1, 52), status: oneOf('pending', 'accepted', 'rejected', 'expired'), countered: optional(bool) }), 50000),
  transfers: list(shape({ id: text, playerId: text, playerName: text, fromId: nullable(text), fromName: text, toId: text, toName: text, fee: range(0, 1e12), season: range(1, 1000), round: range(0, 52) }), 200000),
  academy: academyCheck,
  board: shape({ teamId: nullable(text), targetPosition: range(1, 20), confidence: range(0, 100), status: oneOf('active', 'dismissed'), lastReviewRound: range(0, 46), appointedRound: range(0, 46), startingPoints: optional(range(0, 126)), reviews: list(shape({ round: range(1, 46), confidence: range(0, 100), note: text }), 10) }),
  cup: cupCheck,
  playerHistory: list(shape({ playerId: text, playerName: text, teamId: text, teamName: text, season: range(1, 1000), division: range(1, 4), appearances: range(0, 60), minutes: range(0, 5400), goals: range(0, 1000), titles: list(text, 4) }), 2000000),
  clubHistory: list(shape({ teamId: text, teamName: text, season: range(1, 1000), division: range(1, 4), startYear: optional(integer), group: optional(text), position: range(1, 96), points: range(0, 126), goalsFor: range(0, 1000), goalsAgainst: range(0, 1000), leagueTitle: bool, cupTitle: bool, biggestWin: text, biggestWinMargin: range(0, 1000) }), 250000),
  lastSummary: nullable(shape({ competition, round: range(1, 46), title: text, result: text, teamId: text, position: range(1, 96), positionChange: range(-95, 95), points: range(0, 126), moneyChange: number, absences: list(text, 60), notes: list(text, 10) })),
  jobs: list(shape({ season: range(1, 1000), round: range(0, 46), day: optional(range(0, 365)), fromId: text, toId: text }), 10000),
});

export function encodeSave(data: SaveData): string {
  if (!data.career.settings) return JSON.stringify({ version: 2, data });
  const world = allWorldLeagues(data.career);
  const kickoffEntries = world.flatMap((league) => league.schedule.flatMap((round) => round.matches.flatMap((match) =>
    match.status === 'scheduled' && match.kickoffMinute !== undefined ? [[match.id, match.kickoffMinute] as const] : [])));
  const leagues = world.map(({ phases: _phases, ...league }) => ({ ...league, standings: [],
    schedule: league.schedule.filter((round) => round.matches.every((match) => match.status === 'finished'))
      .map(({ phase: _phase, leg: _leg, ...round }) => round) }));
  const pendingKickoffs = kickoffEntries.length ? Object.fromEntries(kickoffEntries) : undefined;
  return JSON.stringify({ version: data.career.settings.spainYear ? 5 : data.career.settings.pyramidVersion ? 4 : 3,
    data: { ...data, pendingKickoffs, career: { ...data.career, ...arrangeDivisions(leagues, leagues[0]) } } });
}

/** O arquivo é dado externo: rejeita versões e referências inválidas antes de tocar na carreira. */
export function decodeSave(raw: string): SaveData {
  if (raw.length > maxSaveBytes) throw new Error('Arquivo de save muito grande.');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('O arquivo não contém um save JSON válido.'); }
  if (!object(parsed) || ![1, 2, 3, 4, 5].includes(parsed.version as number) || !dataCheck(parsed.data)) throw new Error('Save inválido ou versão incompatível.');
  const data = parsed.data as unknown as SaveData;
  const c = data.career;
  const divisions = worldLeagues(c);
  const allLeagues = allWorldLeagues(c);
  const pendingKickoffs = new Map(Object.entries(data.pendingKickoffs ?? {}));
  const spanish = parsed.version === 5;
  const pyramid = parsed.version === 4 || spanish && !!c.settings?.pyramidVersion;
  const catalog = pyramid ? leagueCatalog : legacyLeagueCatalog;
  const expectedLeagueIds = [...catalog.map(({ id }) => id), ...(pyramid ? [regionalLeagueId] : []),
    ...(spanish ? ['ESP-2', 'ESP-3', spanishReserveId] : [])];
  const year = c.settings && competitionYear(c.settings, c.season);
  if ((parsed.version === 3 || pyramid || spanish) !== !!c.settings || pyramid !== !!c.settings?.pyramidVersion || spanish !== !!c.settings?.spainYear
    || !c.settings && (c.additionalLeagues || allLeagues.some((league) => league.competitionId))) throw new Error('Estrutura da carreira inválida.');
  const startDate = spanish ? c.settings!.activeLeagueIds.every(isSpanishLeague) ? spanishStartDate : pyramidStartDate
    : pyramid ? pyramidStartDate : defaultStartDate;
  if (c.settings && (c.settings.startDate !== startDate || c.settings.day > careerSeasonEnd(c.settings, c.season)
    || c.settings.databaseVersion !== (c.source?.edition ? pyramid ? editionDatabaseVersion : legacyEditionDatabaseVersion : 1))) {
    throw new Error('Versão do catálogo da carreira inválida.');
  }
  if (c.settings && (allLeagues.length !== expectedLeagueIds.length || !expectedLeagueIds.every((id) => allLeagues.some((league) => league.competitionId === id))
    || !c.settings.activeLeagueIds.length || new Set(c.settings.activeLeagueIds).size !== c.settings.activeLeagueIds.length
    || c.settings.activeLeagueIds.some((id) => !expectedLeagueIds.includes(id) || id === regionalLeagueId || id === spanishReserveId)
    || !divisions.includes(c.league) && c.league.id !== regionalLeagueId && !(spanish && c.league.id === spanishReserveId))) throw new Error('Seleção de ligas inválida.');
  if (spanish) {
    const date = careerDate(c.settings!, c.season, c.settings!.day);
    const year = Math.max(pyramidFirstYear, date.getUTCFullYear() - Number(date.getUTCMonth() < 6));
    if (c.settings!.spainYear !== year || spanishLeagueIds.some((id) => !c.settings!.activeLeagueIds.includes(id))) {
      throw new Error('Edição espanhola inválida no save.');
    }
  }
  const allTeams = worldTeams(c);
  const edition = c.source?.edition;
  if (edition && c.source) {
    const { source } = c;
    const providers = new Set(allTeams.flatMap((team) => team.identity ? [team.identity.provider] : []));
    const editions = new Map(source.seasons.map((season) => [season.leagueId, season]));
    if (!(pyramid ? isEditionManifest(edition) : isLegacyEditionManifest(edition)) || source.importedClubs !== edition.clubCount
      || source.fictionalClubs !== (spanish ? maxLeagueClubs - editionClubCount + initialSpanishReserves : 0)
      || allTeams.filter((team) => team.identity).length !== source.importedClubs
      || providers.size !== source.providers.length || !source.providers.every((provider) => providers.has(provider))
      || editions.size !== catalog.length || catalog.some((definition) => {
        const entry = editions.get(definition.id);
        return !entry || entry.division !== definition.division || entry.name !== definition.name;
      }) || edition.status === 'official' && providers.has('demo')) throw new Error('Origem do catálogo da carreira inválida.');
  }
  const ids = allTeams.map((t) => t.id);
  const clubs = new Map(allTeams.map((team) => [team.id, team]));
  const players = [...allTeams.flatMap((t) => t.squad), ...c.freeAgents];
  if (ids.length > maxWorldClubs || new Set(ids).size !== (c.settings ? ids.length : divisions.length * 20) || new Set(players.map((p) => p.id)).size !== players.length
    || !c.league.teams.some((t) => t.id === c.selectedTeamId) || !c.settings && divisions.map((league) => league.teams[0]?.division).sort().some((division, index) => division !== index + 1)
    || allTeams.some((t) => t.squad.length < 11 || t.squad.some((p) => p.currentTeamId !== t.id))
    || c.freeAgents.some((p) => p.currentTeamId !== null)
    || allTeams.some((team) => {
      if (!team.parentClubId) return false;
      const parent = clubs.get(team.parentClubId);
      if (!spanish || team.countryId !== 'ESP' || parent?.countryId !== 'ESP' || parent.id === team.id
        || team.division < 4 && parent.division >= team.division) return true;
      const seen = new Set([team.id]);
      let id: string | undefined = team.parentClubId;
      while (id) {
        if (seen.has(id) || !clubs.has(id)) return true;
        seen.add(id);
        id = clubs.get(id)?.parentClubId;
      }
      return false;
    })) throw new Error('Save contém clubes ou jogadores inconsistentes.');
  const seed = (c.seed ^ Math.imul(c.season - 1, 0x9e3779b9)) >>> 0;
  const reconstruction = spanish ? [...allLeagues].sort((a, b) =>
    Number(isSpanishLeague(b.id)) - Number(isSpanishLeague(a.id)) || a.id.localeCompare(b.id)) : allLeagues;
  for (const l of reconstruction) {
    if (pyramid && l.id === regionalLeagueId) {
      if (l.competitionId !== l.id || l.schedule.length || l.standings.length
        || l.teams.some((team) => team.countryId !== 'BR' || team.leagueId !== l.id || team.division !== 0
          || !team.state || !team.region || regionOfState(team.state) !== team.region)) throw new Error('Clubes regionais inválidos no save.');
      continue;
    }
    if (spanish && l.id === spanishReserveId) {
      if (l.competitionId !== l.id || l.schedule.length || l.standings.length || l.teams.length !== initialSpanishReserves
        || l.teams.some((team) => team.countryId !== 'ESP' || team.leagueId !== l.id || team.division !== 4)) {
        throw new Error('Clubes espanhóis de segundo plano inválidos no save.');
      }
      continue;
    }
    const entry = leagueDefinition(l.competitionId);
    const spain = spanish && isSpanishLeague(l.id) ? { year: c.settings!.spainYear!, offset: spanishSeasonOffset(c.settings!, c.season) } : undefined;
    const definition = spain ? spanishLeagueDefinition(l.id, spain.year) : entry && leagueForSeason(entry, year);
    if (c.settings && (!definition || l.id !== definition.id || l.name !== definition.name || l.teams.length !== definition.participants
      || l.teams.some((team) => team.countryId !== definition.country || team.division !== definition.division || team.leagueId !== definition.id
        || pyramid && definition.country === 'BR' && (!team.state || !team.region || regionOfState(team.state) !== team.region)))) throw new Error('Liga inválida no save.');
    if (!c.settings && (l.teams.length !== 20 || l.teams.some((t) => t.division !== l.teams[0].division))) throw new Error('Divisão inválida no save.');
    let regenerated = c.settings && definition ? configuredLeague(definition, l.teams, c.settings.activeLeagueIds, seed, year, c.settings.pyramidVersion, spain)
      : { ...l, schedule: generateSchedule(l.teams.map((t) => t.id)) };
    const competitionSeed = spain ? leagueSeed(c, regenerated) : seed;
    if (!c.settings && l.schedule.length !== regenerated.schedule.length) throw new Error('Calendário inválido no save.');
    let pending = false;
    l.schedule.forEach((r, index) => {
      const expected = regenerated.schedule[index];
      if (!expected || r.round !== index + 1 || r.day !== expected.day || r.matches.length !== expected.matches.length || r.matches.some((m, i) => m.id !== expected.matches[i].id
        || m.homeTeamId !== expected.matches[i].homeTeamId || m.awayTeamId !== expected.matches[i].awayTeamId
        || (m.status === 'finished') !== (m.score !== null))) throw new Error('Partida inválida no save.');
      const finished = r.matches.every((m) => m.status === 'finished');
      if (c.settings && (!finished || r.day! > c.settings.day)) throw new Error('Data de partida inconsistente no save.');
      if (pending && finished || !finished && r.matches.some((m) => m.status === 'finished')) throw new Error('Rodadas fora de ordem no save.');
      if (!finished) pending = true;
      if (c.settings) {
        regenerated.schedule[index] = { ...expected, matches: r.matches };
        if (regenerated.phases) {
          if (r.matches.some((m) => expected.leg !== 2 && (m.penalties || m.winnerTeamId)
            || m.extraTime && (!spain || expected.leg !== 2) || !m.extraTime && m.events.some((event) => event.minute > 90))) {
            throw new Error('Resultado de eliminatória inválido no save.');
          }
          if (spain && r.round === regenerated.phases.groupRounds) regenerated = prepareSpanishEligibility(regenerated, allLeagues);
          regenerated = closeLeagueRound(regenerated, r.round, competitionSeed, true);
        }
      }
    });
    if (c.settings && definition) {
      const rest = regenerated.schedule.slice(l.schedule.length);
      if (spain && rest[0]?.round === regenerated.phases?.groupRounds && rest[0]?.day === c.settings.day) {
        regenerated = prepareSpanishEligibility(regenerated, allLeagues);
      }
      if (rest[0] && rest[0].day! < c.settings.day) throw new Error('Partida pendente antes da data da carreira.');
      if (pendingKickoffs.size) for (const round of rest) for (const match of round.matches) {
        const minute = pendingKickoffs.get(match.id);
        if (minute === undefined) continue;
        match.kickoffMinute = minute;
        pendingKickoffs.delete(match.id);
      }
      Object.assign(l, regenerated);
    }
    if (!l.phases) l.standings = l.schedule.length ? calculateStandings(l, seed) : [];
  }
  if (pendingKickoffs.size) throw new Error('Horário da partida inválido no save.');
  if (!c.settings && divisions.some((league) => completed(c.league) !== completed(league)) || data.lastRound !== null && data.lastRound > completed(c.league)) throw new Error('Divisões fora de sincronia no save.');
  if (parsed.version === 1) {
    c.systems = createSystems(c);
    c.finances = c.finances.map(({ coachPaymentId: _coachPaymentId, ...entry }) => ({ ...entry, teamId: entry.teamId ?? c.selectedTeamId! }));
    if (data.progress) {
      const lineups: Record<string, Lineup> = {};
      for (const team of c.league.teams) {
        try {
          if (team.id === c.selectedTeamId && c.lineup) {
            lineups[team.id] = c.lineup;
          } else {
            const personality = data.progress.engineVersion === 2 || data.progress.engineVersion === 3 || players.some((p) => p.trait !== undefined);
            const lineup = autoPickLineup(team, undefined, false, personality, data.progress.engineVersion !== 3);
            lineup.substituteIds = team.squad.filter((p) => !lineup.starterIds.includes(p.id) && !p.injury && !p.discipline.suspendedMatches).map((p) => p.id).sort();
            lineups[team.id] = lineup;
          }
        }
        catch (error) { if (!(error instanceof LineupUnavailableError)) throw error; }
      }
      data.progress = { ...data.progress, competition: 'league', lineups };
    }
  } else if (!systemsCheck(c.systems)) throw new Error('Sistemas de carreira inválidos no save.');
  c.systems = { ...c.systems, savedLineups: c.systems.savedLineups ?? [], watchlist: c.systems.watchlist ?? [], loans: c.systems.loans ?? [], milestones: c.systems.milestones ?? [], rivalries: c.systems.rivalries ?? initialRivalries(allTeams) };
  validateSystems(c, ids, players.map((p) => p.id));
  validateCoachFinances(c);
  if (c.systems.coach && !c.systems.coach.finances) c.systems.coach = coachOf(c);
  const lastCup = data.lastCompetition && data.lastCompetition !== 'league' ? managedCup(c, data.lastCompetition) : c.systems.cup;
  if (data.lastCupRound && !lastCup?.rounds.some((r) => r.round === data.lastCupRound && r.matches.every((m) => m.status === 'finished'))) throw new Error('Última partida de copa inválida.');
  if (data.lastCompetition && data.lastCompetition !== 'league' && !data.lastCupRound) throw new Error('Resultado de copa ausente.');
  if (data.progress) validateSaveProgress(c, data.progress);
  if (c.lineup && c.lineup.substituteIds.length > maxReserves) {
    const team = allTeams.find((t) => t.id === c.selectedTeamId)!;
    const oldLineup = c.lineup;
    if (data.progress) data.progress.lineups = { [team.id]: oldLineup, ...data.progress.lineups };
    c.lineup = { ...oldLineup, substituteIds: selectReserves(team.squad.filter((p) => oldLineup.substituteIds.includes(p.id) && !oldLineup.starterIds.includes(p.id))) };
  }
  c.systems.savedLineups = c.systems.savedLineups.map((preset) => {
    if (preset.lineup.substituteIds.length <= maxReserves) return preset;
    const team = allTeams.find((t) => t.id === preset.teamId)!;
    return { ...preset, lineup: { ...preset.lineup, substituteIds: selectReserves(team.squad.filter((p) => preset.lineup.substituteIds.includes(p.id))) } };
  });
  return data;
}

/** Valida o progresso também quando a base da rodada já foi decodificada. */
export function validateSaveProgress(c: Career, progress: NonNullable<SaveData['progress']>): void {
  if (!progressCheck(progress) || progress.minute === 90 && progress.clock === undefined
    || progress.commands.some((cmd, i, commands) => cmd.minute > progress.minute || i > 0 && cmd.minute < commands[i - 1].minute)) {
    throw new Error('Partida em andamento inválida.');
  }
  const kind = progress.competition ?? 'league';
  const cup = kind === 'league' ? undefined : managedCup(c, kind);
  if (kind === 'league') {
    const next = c.league.schedule[completed(c.league)];
    if (!next || c.settings && next.day !== c.settings.day) throw new Error('Partida em andamento inválida.');
  } else if (!cup || !dueCupRound(c, cup)?.matches.some((m) => m.homeTeamId === c.selectedTeamId || m.awayTeamId === c.selectedTeamId)) {
    throw new Error('Etapa em andamento inválida.');
  }
  const liveTeams = [...worldTeams(c), ...(cup ? cupGuests(cup) : [])];
  for (const [id, savedLineup] of Object.entries(progress.lineups ?? {})) {
    const team = liveTeams.find((t) => t.id === id);
    if (!team) throw new Error('Escalação de clube inexistente no save.');
    validateLineup(team, savedLineup);
  }
}

function validateCoachFinances(career: Career): void {
  const coach = career.systems.coach;
  const entries = coach?.finances ?? [];
  const debits = career.finances.filter((entry) => entry.coachPaymentId !== undefined);
  const payments = new Map(debits.map((entry) => [entry.coachPaymentId, entry]));
  const bets = new Map(coach?.bets.map((bet) => [bet.id, bet]));
  const ids = new Set<string>();
  const week = careerWeek(career);
  let balance = 0;
  const fail = () => { throw new Error('Extrato do treinador inconsistente.'); };
  if (payments.size !== debits.length || coach?.finances && !entries.length) fail();
  for (const [index, entry] of entries.entries()) {
    balance += entry.amount;
    if (ids.has(entry.id) || entry.balance !== balance || entry.season > career.season || entry.week > week
      || (entry.kind === 'opening') !== (index === 0)) fail();
    ids.add(entry.id);
    if (entry.kind === 'salary') {
      const debit = payments.get(entry.id);
      if (entry.id !== `salary:${entry.week}` || entry.amount <= 0 || !entry.teamId || debit?.teamId !== entry.teamId
        || debit.season !== entry.season || debit.amount !== -entry.amount || debit.description !== coachSalaryExpense) fail();
      payments.delete(entry.id);
    }
    if (entry.kind === 'bet-stake' || entry.kind === 'bet-payout') {
      const stake = entry.kind === 'bet-stake';
      const bet = bets.get(entry.id.slice(stake ? 'stake:'.length : 'payout:'.length));
      if (!bet || entry.id !== `${stake ? 'stake' : 'payout'}:${bet.id}` || entry.season !== coachBetSeason(bet)
        || (stake ? entry.amount !== -bet.stake || entry.week !== bet.week
          : bet.status !== 'won' || entry.amount !== coachBetPayout(bet) || entry.week < bet.week)) fail();
    }
  }
  if (payments.size || entries.length && balance !== coach?.cash) fail();
}

function validateSystems(c: Career, ids: string[], playerIds: string[]): void {
  const s = c.systems;
  const clubs = new Set(ids);
  const players = new Set(playerIds);
  const club = (id: string | null) => id !== null && clubs.has(id);
  const unique = (values: string[]) => new Set(values).size === values.length;
  const validCampaign = (entry: AwardCampaign) => entry.minutes <= entry.games * (c.settings?.spainYear ? 120 : 90) && entry.goalkeeperMinutes <= entry.minutes
    && entry.cleanSheets <= entry.games && unique(entry.clubs.map((item) => item.teamId))
    && entry.clubs.some((item) => item.teamId === entry.teamId)
    && (['games', 'minutes', 'goals', 'assists'] as const).every((key) => entry.clubs.reduce((sum, item) => sum + item[key], 0) === entry[key]);
  const validSelection = (selection: AwardSelection | null) => !selection || selection.players.length === 11
    && unique(selection.players.map((entry) => entry.playerId))
    && formationSlots(selection.formation).every((slot, index) => selection.players[index].slot === slot && validCampaign(selection.players[index]));
  const editions = s.competitionAwards ?? [];
  const ceremonies = s.seasonAwards ?? [];
  const context = s.awardsContext;
  if (s.calendarHistory?.some(({ id, guaranteedTeamIds }) => guaranteedTeamIds
    && (id !== 'BR-D' || !unique(guaranteedTeamIds) || guaranteedTeamIds.some((teamId) => !club(teamId))))) {
    throw new Error('Vagas da Série D inválidas no histórico.');
  }
  if (!unique(editions.map(({ id, season }) => JSON.stringify([season, id]))) || editions.some((edition) => edition.season > c.season
    || edition.champion.teamId === edition.runnerUp.teamId || (edition.kind === 'league') !== (edition.division !== undefined)
    || !unique(edition.players.map((entry) => entry.kind)) || edition.players.some((entry) => !validCampaign(entry.winner))
    || !validSelection(edition.selection)) || !unique(ceremonies.map((entry) => String(entry.season)))
    || ceremonies.some((entry) => entry.season > c.season || !validSelection(entry.selection) || !unique(entry.coachedClubs) || entry.coachedClubs.some((id) => !club(id)))
    || context && (context.season !== c.season || (!c.settings?.spainYear && context.clubs.length !== worldLeagues(c).reduce((total, league) => total + league.teams.length, 0)) || !unique(context.clubs.map((item) => item.teamId))
      || context.clubs.some((item) => !club(item.teamId)) || !unique(context.players.map((item) => item.playerId)))
    || [...worldTeams(c).flatMap((team) => team.squad), ...c.freeAgents].some((entry) => (entry.marketPrestige?.season ?? 0) > c.season)) {
    throw new Error('Premiações e prestígio de mercado inconsistentes.');
  }
  if (worldTeams(c).flatMap((t) => t.squad).some((p) => p.academyClubId !== undefined && !club(p.academyClubId))) throw new Error('Clube formador inexistente no save.');
  if (!unique(s.watchlist.map((p) => p.playerId)) || s.watchlist.some((p) => p.clubId !== null && !club(p.clubId))
    || !unique(s.savedLineups.map((p) => `${p.teamId}-${p.name}`)) || s.savedLineups.some((p) => !club(p.teamId) || p.lineup.starterIds.length !== 11 || !unique([...p.lineup.starterIds, ...p.lineup.substituteIds]))
    || !unique(s.milestones.map((m) => m.id)) || s.milestones.some((m) => !club(m.teamId) || m.relatedTeamId !== undefined && !club(m.relatedTeamId) || m.season > c.season)
    || !unique(s.rivalries.map((r) => [...r.teamIds].sort().join('/'))) || s.rivalries.some((r) => r.teamIds.length !== 2 || r.teamIds[0] === r.teamIds[1] || r.teamIds.some((id) => !club(id)))) throw new Error('Memória e preferências da carreira inconsistentes.');
  const renewals = s.renewals ?? [];
  if (!unique(renewals.map((entry) => JSON.stringify([entry.teamId, entry.playerId]))) || renewals.some((entry) => !club(entry.teamId))) throw new Error('Negociações de renovação inconsistentes.');
  const loans = s.loans.filter((l) => l.status === 'active');
  if (!unique(s.loans.map((l) => l.id)) || !unique(loans.map((l) => l.playerId)) || s.loans.some((l) => !club(l.fromId) || !club(l.toId) || l.fromId === l.toId || l.season > c.season)
    || loans.some((l) => l.season !== c.season || !worldTeams(c).find((t) => t.id === l.toId)?.squad.some((p) => p.id === l.playerId && p.contract?.salary === l.contract.salary && p.contract?.yearsRemaining === l.contract.yearsRemaining))) throw new Error('Empréstimos inconsistentes no save.');
  if (s.board.teamId !== c.selectedTeamId && s.board.teamId !== null || s.academy.teamId !== c.selectedTeamId && s.academy.teamId !== null
    || s.academy.season !== c.season || s.marketRound > (c.settings ? Math.floor(c.settings.day / 7) + 1 : Math.min(38, completed(c.league) + 1))) throw new Error('Gestão de clube inconsistente no save.');
  if (new Set(s.offers.map((o) => o.id)).size !== s.offers.length || s.offers.some((o) => !club(o.buyerId) || o.status === 'pending' && (!c.league.teams.find((t) => t.id === c.selectedTeamId)!.squad.some((p) => p.id === o.playerId) || o.buyerId === c.selectedTeamId || o.season !== c.season))) throw new Error('Proposta inválida no save.');
  if (s.transfers.some((t) => !club(t.toId) || t.fromId !== null && !club(t.fromId))) throw new Error('Histórico de transferências inválido.');
  if (new Set(s.transfers.map((t) => t.id)).size !== s.transfers.length || s.offers.some((o) => o.expiresRound < o.round || o.season > c.season)) throw new Error('Movimentações de mercado inconsistentes.');
  if (s.playerHistory.some((r) => !club(r.teamId) || r.season > c.season) || s.clubHistory.some((r) => !club(r.teamId) || r.season > c.season)
    || s.jobs.some((j) => !club(j.fromId) || !club(j.toId) || j.fromId === j.toId || j.season > c.season)
    || s.lastSummary && !club(s.lastSummary.teamId)) throw new Error('Histórico da carreira inconsistente.');
  const academies = [s.academy, ...(s.academies ?? [])];
  const prospects = academies.flatMap((academy) => academy.prospects);
  if (!unique(academies.flatMap((academy) => academy.teamId ? [academy.teamId] : [])) || !unique(prospects.map((p) => p.player.id))
    || academies.some((academy) => academy.season !== c.season || academy.teamId !== null && !club(academy.teamId)
      || academy.prospects.filter((p) => p.status === 'promoted').length !== academy.promoted)
    || prospects.some((p) => p.player.currentTeamId !== null || p.player.contract !== null || p.status === 'available' && players.has(p.player.id))) throw new Error('Categorias de base inconsistentes.');
  const sponsors = s.sponsors ?? [];
  if (!unique(sponsors.map((item) => item.teamId)) || sponsors.some((item) => !club(item.teamId) || item.start > c.season + 1 || item.end < item.start || item.end > item.start + 2
    || !unique((item.awardBonuses ?? []).map((clause) => clause.kind)))) throw new Error('Patrocínios inconsistentes.');
  const reports = s.youthReports ?? [];
  if (!unique(reports.map((item) => JSON.stringify([item.teamId, item.playerId]))) || reports.some((item) => !club(item.teamId))) throw new Error('Observações da base inconsistentes.');
  if (s.coach && (!s.coach.name.trim() || s.coach.name.length > 60 || s.coach.lastWeek > careerWeek(c)
    || s.coach.stints.some((entry) => !club(entry.teamId) || entry.season > c.season || entry.ended !== undefined && entry.ended < entry.started
      || entry.games !== entry.wins + entry.draws + entry.losses) || !unique(s.coach.bets.map((bet) => bet.id))
    || s.coach.bets.some((bet) => {
      const season = coachBetSeason(bet);
      return !Number.isInteger(season) || season < 1 || season > c.season || bet.id !== coachBetId(season, bet.matchId);
    }))) throw new Error('Histórico do treinador inconsistente.');
  const national = s.cup;
  const domestic = c.settings ? worldLeagues(c).filter((league) => league.teams[0].countryId === 'BR').flatMap((league) => league.teams.map((team) => team.id)) : ids;
  const pyramid = !!c.settings?.pyramidVersion;
  const cupSize = pyramid ? Math.min(60, Math.floor(domestic.length / 4) * 4) : domestic.length;
  const small = !!c.settings && cupSize >= 16 && cupSize <= 32;
  const nationalWeeks = small ? careerConfig.cupWeeks.slice(1) : careerConfig.cupWeeks;
  if (national.weeks?.join() !== (small ? nationalWeeks.join() : undefined) || national.guestIds
    || national.days?.join() !== (pyramid && cupSize ? pyramidCupDates.national.slice(-nationalWeeks.length).join() : undefined)
    || c.settings && (national.status === 'active') !== !!domestic.length) throw new Error('Regulamento nacional inválido.');
  validateCup(national, domestic, nationalWeeks, small ? [cupSize - 16, 8, 4, 2, 1] : [cupSize - 32, 16, 8, 4, 2, 1], (small ? 32 : 64) - cupSize);
  const states = s.stateCups ?? [];
  const continental = s.continentalCups ?? [];
  const south = c.settings ? !!domestic.length || c.settings.activeLeagueIds.includes('ARG-1') : !!c.extraLeague;
  if (states.length !== (c.settings ? cupSize / 4 : c.extraLeague ? ids.length / 4 : 0) || continental.length !== (south && c.season > 1 ? 2 : 0)) throw new Error('Competições da temporada inválidas.');
  if (!unique([national, ...states, ...continental].map((cup) => cup.id))) throw new Error('Competições duplicadas.');
  const entrants = (cup: Cup) => cup.rounds[0]?.matches.flatMap((m) => [m.homeTeamId, m.awayTeamId]) ?? [];
  if (states.some((cup) => cup.guestIds || cup.status !== 'active' || cup.weeks?.join() !== '0,0'
    || cup.days?.join() !== (pyramid ? pyramidCupDates.state.join() : undefined)) || new Set(states.flatMap(entrants)).size !== (states.length ? cupSize : 0)) throw new Error('Estaduais inválidos.');
  for (const cup of states) validateCup(cup, domestic, [0, 0], [2, 1], 0);
  const guests = continental.flatMap((cup) => cup.guestIds ?? []);
  if (!unique(guests) || guests.some(club) || !unique(continental.flatMap(entrants))) throw new Error('Participantes continentais inválidos.');
  for (const [index, cup] of continental.entries()) {
    const weeks = index === 0 ? [10, 24, 37] : [11, 25, 38];
    if (cup.status !== 'active' || cup.weeks?.join() !== weeks.join() || cup.guestIds?.length !== 4 || cup.guestIds.some((id) => !entrants(cup).includes(id))
      || cup.days?.join() !== (pyramid ? (index ? pyramidCupDates.secondContinental : pyramidCupDates.firstContinental).join() : undefined)) throw new Error('Torneio continental inválido.');
    const eligible = c.settings ? worldLeagues(c).filter((league) => ['BR', 'ARG'].includes(league.teams[0].countryId!)).flatMap((league) => league.teams.map((team) => team.id)) : ids;
    validateCup(cup, [...eligible, ...cup.guestIds], weeks, [4, 2, 1], 0);
  }
  const settings = c.settings;
  if (settings && allCups(c).some((cup) => cup.rounds.some((round) => round.matches.every((match) => match.status === 'finished')
    ? cupDay(cup, round) > settings.day : cupDay(cup, round) < settings.day))) throw new Error('Data de copa inconsistente no save.');
}

function validateCup(cup: Cup, ids: string[], weeks: readonly number[], sizes: number[], byes: number): void {
  if (cup.status === 'deferred') { if (cup.rounds.length || cup.championId || cup.byeTeamIds.length) throw new Error('Copa adiada inválida.'); return; }
  if (!cup.rounds.length || cup.byeTeamIds.length !== byes || cup.byeTeamIds.some((id) => !ids.includes(id)) || cup.rounds.length > weeks.length) throw new Error('Sorteio da copa inválido.');
  let expectedIds: string[] | null = null;
  cup.rounds.forEach((r, index) => {
    const participants = r.matches.flatMap((m) => [m.homeTeamId, m.awayTeamId]);
    if (r.round !== index + 1 || r.afterRound !== weeks[index] || r.matches.length !== sizes[index]
      || participants.some((id) => !ids.includes(id)) || new Set(participants).size !== participants.length
      || r.matches.some((m, i) => m.id !== `${cup.id}-${index}-${i}` || m.homeTeamId === m.awayTeamId || (m.status === 'finished') !== (m.score !== null))) throw new Error('Chave da copa inválida.');
    if (index === 0 && new Set([...participants, ...cup.byeTeamIds]).size !== sizes[0] * 2 + byes) throw new Error('Participantes da copa inconsistentes.');
    if (expectedIds && participants.some((id, i) => id !== expectedIds![i])) throw new Error('Classificação da copa inconsistente.');
    const finished = r.matches.every((m) => m.status === 'finished');
    if (!finished && (index < cup.rounds.length - 1 || r.matches.some((m) => m.status === 'finished'))) throw new Error('Etapas da copa fora de ordem.');
    for (const m of r.matches) if (m.status === 'finished') {
      const score = m.score!;
      const winner = m.forfeitTeamIds?.length === 2 ? [m.homeTeamId, m.awayTeamId].includes(m.winnerTeamId!) ? m.winnerTeamId : null
        : score.home === score.away ? m.penalties && m.penalties.home !== m.penalties.away ? m.penalties.home > m.penalties.away ? m.homeTeamId : m.awayTeamId : null : score.home > score.away ? m.homeTeamId : m.awayTeamId;
      if (m.winnerTeamId !== winner || !winner) throw new Error('Vencedor da copa inválido.');
    }
    expectedIds = finished ? [...r.matches.map((m) => m.winnerTeamId!), ...(index === 0 ? cup.byeTeamIds : [])] : null;
  });
  if (expectedIds && cup.rounds.length < weeks.length) throw new Error('Próxima etapa da copa ausente.');
  const final = cup.rounds[weeks.length - 1]?.matches[0];
  if (cup.championId !== (final?.status === 'finished' ? final.winnerTeamId : null)) throw new Error('Campeão da copa inconsistente.');
}

const completed = (league: Career['league']) => league.schedule.filter((r) => r.matches.every((m) => m.status === 'finished')).length;
