import type { League, Lineup, Player, Team } from '../models';
import type { CareerSource } from '../../data/catalog';
import { generateLeague } from '../generators/league';
import { generateTeam } from '../generators/team';
import { adjustAttributes, calculateOverall } from '../generators/player';
import { createRng, randomInt } from '../generators/random';
import { calculateStandings, generateSchedule, getTopScorers, formationSlots } from '../league';
import type { CareerSystems } from './types';
import { createSystems } from './bootstrap';
import { careerConfig as config } from './config';
import { arrangeDivisions, replaceTeams, requireManagedClub, worldLeagues, worldTeams } from './world';
import { activeLoan, appendTransfer, canSell, rosterSize, signingInterest, spendingRoom, returnLoans } from './market';
import { derbyAttendance } from './stories';
import { archiveSeason } from './history';
import { advanceAcademies, createAcademy } from './academy';
import { prepareAiSponsors, settleSponsors, sponsorWeekly } from './sponsors';
import { coachSeasonEnd } from './coach';
import { createBoard } from './board';
import { allCups, createContinentalCups, createCup, createInternationalCups, createStateCups, resolveBackgroundCup } from './cup';
import { agePrestige, completeSeasonAwards, finalizeLeagueAwards, prestigeOf, retainedPrestige } from './awards';
import type { CareerSettings } from './leagueCatalog';
import { careerDate, careerSeasonEnd, countryOf, fixtureCount, leagueDefinition, pyramidFirstYear, regionalLeagueId,
  spanishEditionLabel, spanishReserveId, spanishStartDate } from './leagueCatalog';
import { renewConfiguredLeagues } from './international';
import { isLocalClub, lowerDivisionEconomy } from './brazil';
import { financialRounds, leagueChampions, leagueComplete, promotedClubs, relegatedClubs, spanishPhase } from '../league/phases';
import { spanishReserveIncome } from './spain';
import { spanishLeagueIncome } from './spainRules';

export interface FinanceEntry {
  teamId?: string;
  coachPaymentId?: string;
  season: number;
  round: number;
  description: string;
  amount: number;
  balance: number;
}
export interface SeasonSummary {
  edition?: string;
  teamId?: string;
  teamName?: string;
  cupChampion?: string;
  season: number;
  division: number;
  position: number;
  points: number;
  champion: string;
  topScorer: string;
  promoted: string[];
  relegated: string[];
}
export interface Career {
  settings?: CareerSettings;
  additionalLeagues?: League[];
  source?: CareerSource;
  systems: CareerSystems;
  league: League;
  otherLeague: League;
  extraLeague?: League;
  selectedTeamId: string | null;
  seed: number;
  season: number;
  lineup: Lineup | null;
  finances: FinanceEntry[];
  history: SeasonSummary[];
  freeAgents: Player[];
  news: string[];
}

export const seasonSeed = (career: Pick<Career, 'seed' | 'season'>) => (career.seed ^ Math.imul(career.season - 1, 0x9e3779b9)) >>> 0;
export const leagueSeed = (career: Pick<Career, 'seed' | 'season'>, league: League) => {
  const phase = spanishPhase(league);
  return seasonSeed(phase ? { seed: career.seed, season: phase.year - pyramidFirstYear + 1 } : career);
};
export const isWindowOpen = (round: number) => round <= 4 || (round >= 20 && round <= 23);
export const transferRound = (career: Career, round: number) => career.settings ? Math.min(52, Math.floor(career.settings.day / 7) + 1) : round;
export function tradeOpen(career: Career, round: number, buyer = career.league.teams.find((team) => team.id === career.selectedTeamId)) {
  const definition = leagueDefinition(buyer?.leagueId === regionalLeagueId ? 'BR-D' : buyer?.leagueId === spanishReserveId ? 'ESP-3' : buyer?.leagueId);
  return career.settings ? !!definition?.transferMonths.includes(careerDate(career.settings, career.season, career.settings.day).getUTCMonth() + 1) : isWindowOpen(round);
}
export const payroll = (team: Team) => team.squad.reduce((sum, p) => sum + (p.contract?.salary ?? 0), 0);
export const playerValue = (player: Player) => Math.round(10000 * (player.overall / 10) ** 3
  * (player.age <= 23 ? 1.3 : Math.max(0.3, 1.15 - (player.age - 24) * 0.07)) * (1 + prestigeOf(player)) / 1000) * 1000;
export const askingPrice = (player: Player) => Math.round(player.marketValue * 1.15 / 1000) * 1000;
export const sellingPrice = (player: Player) => Math.round(player.marketValue * .85 / 1000) * 1000;

function prepareLeague(base: League, teams: Team[], division: number, seed: number, divisionCount = 2): League {
  const league: League = {
    ...base, id: `${base.id.replace(/-division-[123]/g, '')}-division-${division}`, name: `Liga dos Horizontes · Divisão ${division}`,
    teams: teams.map((team) => ({ ...team, division })),
    schedule: generateSchedule(teams.map((t) => t.id)), standings: [],
    rules: { promotionSpots: division > 1 ? 4 : 0, qualificationSpots: division === 2 ? 4 : 0, relegationSpots: division < divisionCount ? 4 : 0 },
  };
  league.standings = calculateStandings(league, seed);
  return league;
}

export function createCareer(seed: number, expanded = false): Career {
  const world = generateLeague(seed, expanded ? 60 : 40);
  world.teams = world.teams.map((team) => ({ ...team, budget: Math.round(team.payroll * (config.initialCashMonths + team.reputation * config.initialCashReputationFactor)), squad: team.squad.map((p) => ({ ...p, potential: Math.max(p.overall, Math.min(94, p.overall + (p.age <= 23 ? 12 : p.age <= 27 ? 5 : 0))) })) }));
  const top = expanded ? world.teams.slice(40) : world.teams.filter((_, index) => index % 2 === 1);
  const bottom = expanded ? world.teams.slice(20, 40) : world.teams.filter((_, index) => index % 2 === 0);
  const free = generateTeam((seed ^ 0xf4ee) >>> 0, 30).squad.map((p, i) => ({ ...p, id: `free-${seed}-${i}`, currentTeamId: null, contract: null, potential: Math.max(p.overall, Math.min(90, p.overall + (p.age < 24 ? 14 : 3))) }));
  const base = {
    league: prepareLeague(world, top, 1, seed), otherLeague: prepareLeague(world, bottom, 2, seed, expanded ? 3 : 2),
    extraLeague: expanded ? prepareLeague(world, world.teams.slice(0, 20), 3, seed, 3) : undefined,
    selectedTeamId: null, seed, season: 1, lineup: null, finances: [], history: [], freeAgents: free, news: [],
  };
  return { ...base, systems: createSystems(base) };
}

const changeTeams = replaceTeams;

export function addFinance(career: Career, teamId: string, round: number, description: string, amount: number,
  recordForAllClubs = false, coachPaymentId?: string): Career {
  const team = worldTeams(career).find((t) => t.id === teamId)!;
  const balance = team.budget + amount;
  const next = changeTeams(career, [{ ...team, budget: balance }]);
  if (recordForAllClubs || coachPaymentId || teamId === career.selectedTeamId) {
    next.finances = [...career.finances, { teamId, season: career.season, round, description, amount, balance, ...(coachPaymentId ? { coachPaymentId } : {}) }];
  }
  return next;
}

/** Receitas e despesas aplicadas uma única vez, ao confirmar uma rodada completa. */
export function settleRound(career: Career, round: number): Career {
  return worldLeagues(career).reduce((next, league) => settleLeagueRound(next, league, round), career);
}

export function settleLeagueRound(career: Career, league: League, round: number): Career {
  const entries: FinanceEntry[] = [];
  const prize = leagueDefinition(league.competitionId)?.prize;
  const stage = league.schedule.find((entry) => entry.round === round)!;
  const homeGames = new Map(stage.matches.map((match) => [match.homeTeamId, match]));
  const positions = new Map(league.standings.map((row) => [row.teamId, row.position]));
  const winners = new Set(stage.matches.map((match) => match.winnerTeamId));
  const spanish = spanishPhase(league);
  const isFinal = round === (league.phases?.finalRound ?? league.schedule.length);
  const teams = league.teams.map((team) => {
      let balance = team.budget;
      const record = (description: string, amount: number) => {
        balance += amount;
        if (team.id === career.selectedTeamId) entries.push({ teamId: team.id, season: career.season, round, description, amount, balance });
      };
      const match = homeGames.get(team.id);
      const position = positions.get(team.id)!;
      const attendance = Math.round(team.stadium.capacity * Math.max(.35, Math.min(1, (.45 + team.reputation / 200 + (10 - position) * .008) * (match ? derbyAttendance(career, team, match.awayTeamId) : 1))));
      const local = league.id === 'BR-D';
      if (match && !match.forfeitTeamIds?.length) record(`Bilheteria líquida · ${attendance.toLocaleString('pt-BR')} torcedores`,
        Math.round(attendance * team.stadium.ticketPrice * (local ? lowerDivisionEconomy.homeGateShare : config.netGateShare)));
      if (local && winners.has(team.id)) record('Premiação · vitória na eliminatória', lowerDivisionEconomy.stagePrize);
      if (!local && round <= financialRounds(league)) {
        record('Patrocínio semanal', Math.round(sponsorWeekly(career, team, round)));
        if (spanish) record('Receita da liga · cota da divisão', spanishLeagueIncome[league.id]);
        record('Salários · 1/4 da folha mensal', -Math.round(team.payroll / 4));
        record('Manutenção do estádio', -Math.round(team.stadium.capacity * config.stadiumCostPerSeat));
        if (team.budget < 0) record('Juros da dívida · 1%', -Math.ceil(Math.abs(team.budget) * config.weeklyDebtInterest));
      }
      if (isFinal && (!local || position <= 6)) {
        if (local) record(`Premiação · ${position}º lugar`, (7 - position) * (prize ?? lowerDivisionEconomy.stagePrize));
        else record(`Premiação · ${position}º lugar`, Math.round((league.teams.length / (spanish?.groups.length ?? 1) - position + 1) * (prize ?? 150000 / team.division)));
      }
      return balance === team.budget ? team : { ...team, budget: balance };
  });
  const next = { ...changeTeams(career, teams), finances: entries.length ? [...career.finances, ...entries] : career.finances };
  return isFinal ? finalizeLeagueAwards(next, league) : next;
}

export function localWeeklyAccounts(career: Career, team: Team) {
  const config = lowerDivisionEconomy;
  return [
    ['Patrocínio semanal', Math.round(sponsorWeekly(career, team))],
    ['Receita local · sócios e apoio regional', Math.round(Math.min(team.payroll, 180_000) / 4 * config.communityIncome
      + (team.leagueId === regionalLeagueId ? config.regionalSales : 0))],
    ['Salários · 1/4 da folha mensal', -Math.round(team.payroll * 12 / config.operatingWeeks)],
    ['Manutenção do estádio', -Math.round(team.stadium.capacity * config.maintenancePerSeat)],
    ['Juros da dívida', team.budget < 0 ? -Math.ceil(-team.budget * config.debtInterest) : 0],
  ] as const;
}

export function settleLocalWeek(career: Career, week: number): Career {
  const finances = [...career.finances];
  const teams = worldTeams(career).filter(isLocalClub).map((team) => {
    let balance = team.budget;
    for (const [description, amount] of localWeeklyAccounts(career, team)) {
      balance += amount;
      if (amount && team.id === career.selectedTeamId) finances.push({ season: career.season, round: week, teamId: team.id, description, amount, balance });
    }
    return { ...team, budget: balance };
  });
  return { ...replaceTeams(career, teams), finances };
}

/** Proposta e contrato são validados juntos; nenhuma movimentação parcial de dinheiro. */
export function buyPlayer(career: Career, playerId: string, offer: number, salary: number, years: number, round: number): Career {
  requireManagedClub(career);
  round = transferRound(career, round);
  if (!tradeOpen(career, round)) throw new Error('A janela de contratações está fechada.');
  if (![offer, salary, years].every(Number.isSafeInteger) || offer < 0 || offer > 1e12 || salary < 100 || salary > 1e10 || years < 1 || years > 5) throw new Error('Informe valores válidos e contrato de 1 a 5 anos.');
  const teams = worldTeams(career);
  const buyer = teams.find((t) => t.id === career.selectedTeamId)!;
  const seller = teams.find((t) => t.squad.some((p) => p.id === playerId));
  const player = seller?.squad.find((p) => p.id === playerId) ?? career.freeAgents.find((p) => p.id === playerId);
  if (!player || seller?.id === buyer.id) throw new Error('Jogador indisponível para compra.');
  if (activeLoan(career, playerId)) throw new Error('Jogador emprestado só pode ser negociado após o retorno.');
  if (rosterSize(career, buyer.id) >= 35) throw new Error('Seu elenco atingiu o limite de 35 jogadores, incluindo retornos de empréstimo.');
  if (buyer.budget < offer || buyer.budget < 0) throw new Error('Saldo insuficiente para contratar. Venda jogadores para equilibrar as contas.');
  if (seller && !canSell(seller, player)) throw new Error('O clube não aceita perder a cobertura necessária para essa formação.');
  const ask = seller ? askingPrice(player) : 0;
  if (offer < ask) throw new Error(`Contraproposta do clube: R$ ${ask.toLocaleString('pt-BR')}.`);
  const wantedSalary = signingInterest(player, buyer, seller).salary;
  if (salary < wantedSalary) throw new Error(`O jogador pede salário de R$ ${wantedSalary.toLocaleString('pt-BR')} por mês.`);
  if (career.settings && spendingRoom(buyer) < offer + salary * config.salaryReserveMonths) throw new Error('A contratação precisa preservar a reserva salarial.');
  const signed = { ...player, currentTeamId: buyer.id, contract: { salary, yearsRemaining: years } };
  let next = changeTeams(career, [
    { ...buyer, squad: [...buyer.squad, signed] },
    ...(seller ? [{ ...seller, squad: seller.squad.filter((p) => p.id !== playerId) }] : []),
  ]);
  next = addFinance(next, buyer.id, round, `Compra · ${player.name}`, -offer);
  if (seller) next = addFinance(next, seller.id, round, `Venda · ${player.name}`, offer);
  next = appendTransfer(next, player, seller, buyer, offer, round);
  return { ...next, freeAgents: next.freeAgents.filter((p) => p.id !== playerId), news: [`${player.name} contratado por ${buyer.name}.`, ...next.news].slice(0, 20) };
}

export function sellPlayer(career: Career, playerId: string, round: number): Career {
  requireManagedClub(career);
  round = transferRound(career, round);
  if (!tradeOpen(career, round)) throw new Error('A janela de contratações está fechada.');
  const seller = career.league.teams.find((t) => t.id === career.selectedTeamId)!;
  const player = seller.squad.find((p) => p.id === playerId);
  if (!player) throw new Error('Jogador fora do seu elenco.');
  if (activeLoan(career, playerId)) throw new Error('Jogador emprestado só pode ser negociado após o retorno.');
  if (!canSell(seller, player)) throw new Error('Mantenha pelo menos 18 jogadores e cobertura para sua formação.');
  const price = sellingPrice(player);
  const buyer = worldTeams(career)
    .filter((t) => t.id !== seller.id && tradeOpen(career, round, t) && spendingRoom(t) >= price + (player.contract?.salary ?? 1000) * config.salaryReserveMonths && rosterSize(career, t.id) < 35)
    .sort((a, b) => a.squad.filter((p) => p.primaryPosition === player.primaryPosition).length - b.squad.filter((p) => p.primaryPosition === player.primaryPosition).length || b.budget - a.budget)[0];
  if (!buyer) throw new Error('Nenhum clube tem orçamento para essa compra agora.');
  let next = changeTeams(career, [
    { ...seller, squad: seller.squad.filter((p) => p.id !== playerId) },
    { ...buyer, squad: [...buyer.squad, { ...player, currentTeamId: buyer.id }] },
  ]);
  next = addFinance(next, seller.id, round, `Venda · ${player.name}`, price);
  next = addFinance(next, buyer.id, round, `Compra · ${player.name}`, -price);
  next = appendTransfer(next, player, seller, buyer, price, round);
  return { ...next, lineup: null, news: [`${player.name} vendido para ${buyer.name}.`, ...next.news].slice(0, 20) };
}

export const hybridSpain = (career: Career) => !!career.settings?.spainYear && career.settings.startDate !== spanishStartDate;
export const careerLeaguesComplete = (career: Career) => worldLeagues(career).every((league) =>
  (hybridSpain(career) && !!spanishPhase(league)) || leagueComplete(league));

export function nextSeason(career: Career, whileUnemployed = false): Career {
  if (career.settings && (career.settings.pyramidVersion || career.settings.spainYear)
    && career.settings.day < careerSeasonEnd(career.settings, career.season)) throw new Error('Avance o calendário até o fim da temporada.');
  if (!careerLeaguesComplete(career)) throw new Error('Conclua a temporada antes de continuar.');
  if (career.systems.board.status === 'dismissed' && !whileUnemployed) throw new Error('Aceite um novo emprego para continuar sua carreira.');
  if (allCups(career).some((cup) => cup.status === 'active' && !cup.championId)) throw new Error('Conclua a copa antes de começar a próxima temporada.');
  career = completeSeasonAwards(career);
  const performance = retainedPrestige(career);
  const beforeSponsorReview = career.systems.board.confidence;
  career = archiveSeason(settleSponsors(career), hybridSpain(career) ? 'annual' : undefined);
  const sponsorTrustLoss = Math.max(0, beforeSponsorReview - career.systems.board.confidence);
  career = returnLoans(career);
  const divisions = worldLeagues(career).filter((league) => !career.settings || league.teams[0].countryId === career.league.teams[0].countryId)
    .sort((a, b) => a.teams[0].division - b.teams[0].division);
  const movement = new Map<string, number>();
  for (const [index, division] of (career.settings ? [] : divisions).entries()) {
    if (index > 0) for (const row of division.standings.slice(0, 4)) movement.set(row.teamId, -1);
    if (index < divisions.length - 1) for (const row of division.standings.slice(-4)) movement.set(row.teamId, 1);
  }
  const allTeams = worldTeams(career);
  const managed = career.league.teams.find((team) => team.id === career.selectedTeamId);
  const boundary = Math.min(managed?.division ?? 0, divisions.length - 1);
  const upper = divisions[boundary - 1];
  const lower = divisions[boundary];
  const ownDivision = managed?.division ?? 0;
  const spanish = spanishPhase(career.league);
  const promotedIds = career.settings?.pyramidVersion || spanish ? promotedClubs(career.league) : lower ? promotedClubs(lower) : [];
  const relegatedIds = career.settings?.pyramidVersion || spanish ? relegatedClubs(career.league) : upper ? relegatedClubs(upper) : [];
  const names = (ids: string[]) => ids.map((id) => allTeams.find((t) => t.id === id)!.name);
  const row = career.league.standings.find((r) => r.teamId === career.selectedTeamId);
  const top = getTopScorers(career.league)[0];
  const ownGroup = spanish?.groups.find((group) => group.teamIds.includes(career.selectedTeamId!));
  const champion = leagueChampions(career.league).find((id) => !ownGroup || ownGroup.teamIds.includes(id));
  const summary: SeasonSummary = { teamId: career.selectedTeamId!, teamName: managed!.name,
    edition: spanish ? spanishEditionLabel(spanish.year) : undefined,
    cupChampion: allTeams.find((t) => t.id === career.systems.cup.championId)?.name ?? 'Não disputada', season: career.season, division: ownDivision, position: row?.position ?? 0, points: row?.points ?? 0,
    champion: career.league.teams.find((t) => t.id === champion)?.name ?? 'Sem competição nacional',
    topScorer: top ? `${top.playerName} · ${top.goals} gols` : 'Sem gols', promoted: names(promotedIds), relegated: names(relegatedIds) };
  const seed = seasonSeed({ ...career, season: career.season + 1 });
  const rng = createRng(seed);
  const { updated, released, news } = evolveClubSeasons(career, allTeams, rng, performance, whileUnemployed,
    hybridSpain(career) ? 'annual' : undefined);
  const leagues = career.settings ? renewConfiguredLeagues(career, updated, seed) : divisions.map((division, index) => {
    const renewed = prepareLeague(division,
      updated.filter((team) => team.division + (movement.get(team.id) ?? 0) === index + 1), index + 1, seed, divisions.length);
    return index === 0 && career.source?.providers.includes('file') ? { ...renewed, name: division.name } : renewed;
  });
  const own = leagues.find((l) => l.teams.some((t) => t.id === career.selectedTeamId))!;
  const ownClub = own.teams.find((t) => t.id === career.selectedTeamId)!;
  const board = hybridSpain(career) && spanishPhase(own) ? career.systems.board : createBoard(ownClub, own);
  const developmentYear = career.settings?.spainYear ? careerDate(career.settings, career.season + 1, 0).getUTCFullYear() : undefined;
  const newcomers = generateTeam(randomInt(rng, 0, 0xffff_ffff), 25).squad.slice(0, 10).map((p, i) => ({ ...p, id: `free-${seed}-season-${career.season + 1}-${i}`, currentTeamId: null, contract: null,
    ...(developmentYear ? { lastDevelopmentYear: developmentYear } : {}) }));
  const remainingFree = career.freeAgents.filter((p) => p.age < 36).map((p) => ({ ...agePrestige(p, career.season, performance), age: p.age + 1, fitness: 100, injury: null, discipline: { yellowCards: 0, suspendedMatches: 0 },
    ...(developmentYear ? { lastDevelopmentYear: developmentYear } : {}) }));
  const divisionsNext = arrangeDivisions(leagues, own);
  if (own.id === regionalLeagueId && career.league.id !== regionalLeagueId) news.push('O clube ficou fora das divisões nacionais. Você segue no cargo e pode disputar uma vaga na próxima edição da Série D ou aceitar outro emprego.');
  if (own.id === spanishReserveId && career.league.id !== spanishReserveId) news.push('O clube caiu para as divisões espanholas não jogáveis e pode voltar à Primera Federación em outra edição.');
  const priorContext = career.systems.awardsContext;
  const spanishPlayers = hybridSpain(career) ? new Set(worldLeagues(career).filter(spanishPhase).flatMap((league) => league.schedule
    .flatMap(({ matches }) => matches.flatMap(({ homeLineup, awayLineup }) => [homeLineup, awayLineup]
      .flatMap((lineup) => lineup ? [...lineup.starterIds, ...lineup.substituteIds] : []))))) : new Set<string>();
  const continuingContext = priorContext && spanishPlayers.size ? { season: career.season + 1,
    players: priorContext.players.filter(({ playerId }) => spanishPlayers.has(playerId)),
    clubs: priorContext.clubs.filter(({ teamId }) => allTeams.find(({ id }) => id === teamId)?.countryId === 'ESP'),
  } : undefined;
  const next: Career = { ...career, ...divisionsNext, settings: career.settings && { ...career.settings, day: 0,
    ...(career.settings.startDate === spanishStartDate ? { spainYear: career.settings.spainYear! + 1 } : {}) }, season: career.season + 1, lineup: null,
    finances: [...career.finances, { teamId: ownClub.id, season: career.season + 1, round: 0, description: 'Saldo inicial da temporada', amount: 0, balance: ownClub.budget }],
    history: whileUnemployed || hybridSpain(career) && managed?.countryId === 'ESP' ? career.history : [...career.history, summary], freeAgents: [...remainingFree, ...released, ...newcomers], news: [`Temporada ${career.season + 1}: elenco atualizado e calendário pronto.`, ...news].slice(0, 20),
    systems: { ...career.systems, awardsContext: continuingContext, lastSummary: null, marketRound: 0, renewals: [], academies: [], youthReports: [], offers: career.systems.offers.map((o) => o.status === 'pending' ? { ...o, status: 'expired' } : o),
      academy: createAcademy(ownClub, seed, career.season + 1),
      board: whileUnemployed ? { ...board, status: 'dismissed' } : { ...board, confidence: board.confidence - sponsorTrustLoss },
      ...(career.settings ? createInternationalCups({ ...career, ...divisionsNext }, seed, career.season + 1, career) : { cup: createCup(leagues.flatMap((league) => league.teams), seed, career.season + 1),
      stateCups: career.extraLeague ? createStateCups(allTeams, seed) : undefined,
      continentalCups: career.extraLeague ? createContinentalCups(divisions[0].standings.map((row) => row.teamId), career.systems.cup.championId, seed) : undefined }) } };
  return resolveBackgroundCup(prepareAiSponsors(advanceAcademies(career, coachSeasonEnd(career, next))), whileUnemployed);
}

export function evolveClubSeasons(career: Career, teams: Team[], rng: ReturnType<typeof createRng>,
  performance: ReturnType<typeof retainedPrestige>, whileUnemployed: boolean, scope?: 'annual' | 'spain') {
  const row = career.league.standings.find(({ teamId }) => teamId === career.selectedTeamId);
  const developmentYear = career.settings?.spainYear ? careerDate(career.settings, career.season + Number(scope !== 'spain'), 0).getUTCFullYear() : undefined;
  const developed = developmentYear ? { lastDevelopmentYear: developmentYear } : {};
  const preseason = { fitness: 100, injury: null, discipline: { yellowCards: 0, suspendedMatches: 0 } };
  const released: Player[] = [];
  const news: string[] = [];
  const loans = new Set(scope === 'spain' ? career.systems.loans.filter(({ status }) => status === 'active').map(({ playerId }) => playerId) : []);
  const minutes = new Map<string, number>();
  for (const record of career.systems.playerHistory) if (record.season === career.season) minutes.set(record.playerId, (minutes.get(record.playerId) ?? 0) + record.minutes);
  const performanceByClub = new Map(career.settings ? worldLeagues(career).flatMap((league) => {
    const phases = spanishPhase(league);
    const groups = phases && phases.groups.length > 1 ? phases.groups.map((group) =>
      league.teams.filter(({ id }) => group.teamIds.includes(id))) : [league.teams];
    const rankings = groups.flatMap((group) => [...group].sort((a, b) => b.reputation - a.reputation || a.id.localeCompare(b.id))
      .map((team, index) => [team.id, { rank: index + 1, size: group.length }] as const));
    const expected = new Map(rankings);
    return league.standings.map((standing) => {
      const { rank, size } = expected.get(standing.teamId)!;
      return [standing.teamId, (rank - standing.position) / size] as const;
    });
  }) : []);
  const updated = teams.map((team) => {
    if (scope && (team.countryId === 'ESP') !== (scope === 'spain')) return team;
    const squad = team.squad.flatMap((player): Player[] => {
      if (developmentYear && player.lastDevelopmentYear === developmentYear) return [{ ...player, ...preseason }];
      if (player.age >= 37 && !loans.has(player.id)) { if (team.id === career.selectedTeamId) news.push(`${player.name} se aposentou.`); return []; }
      const played = minutes.get(player.id) ?? 0;
      const potential = player.potential ?? Math.max(player.overall, Math.min(94, player.overall + (player.age < 24 ? 12 : 3)));
      const gain = player.age < 24 ? randomInt(rng, 0, played >= 900 ? 3 : 1) : player.age >= 30 ? -randomInt(rng, 1, 2) : randomInt(rng, -1, 1);
      const change = Math.min(gain, Math.max(0, potential - player.overall));
      const attributes = adjustAttributes(player.attributes, change);
      const morale = player.marketPrestige?.season === career.season ? 75 + Math.min(6, Math.max(0, player.morale - 75)) : 75;
      const evolved = { ...agePrestige(player, career.season, performance), potential, age: player.age + 1, attributes, overall: calculateOverall(attributes, player.primaryPosition),
        ...preseason, ...developed, morale };
      evolved.marketValue = playerValue(evolved);
      if (loans.has(player.id)) return [evolved];
      const remaining = (player.contract?.yearsRemaining ?? 1) - 1;
      if (remaining <= 0 && team.id === career.selectedTeamId && !whileUnemployed && team.leagueId !== regionalLeagueId && team.leagueId !== spanishReserveId) {
        released.push({ ...evolved, currentTeamId: null, contract: null });
        news.push(`${player.name} saiu ao fim do contrato.`);
        return [];
      }
      return [{ ...evolved, contract: { salary: player.contract?.salary ?? 10000, yearsRemaining: remaining > 0 ? remaining : 3 } }];
    });
    // Reposição emergencial preserva posições e 18 atletas; promoções especiais são escolhas do técnico.
    const academy = generateTeam(randomInt(rng, 0, 0xffff_ffff), Math.max(5, team.reputation - 25));
    const desired = new Map(academy.squad.map((p) => [p.primaryPosition, academy.squad.filter((q) => q.primaryPosition === p.primaryPosition).length]));
    const required = formationSlots(team.defaultTactic.formation);
    const nationality = team.countryId ? countryOf(team.countryId).name : undefined;
    let youthIndex = 0;
    for (const [position, defaultCount] of desired) {
      const count = team.id === career.selectedTeamId ? Math.min(defaultCount, Math.max(1, required.filter((slot) => slot === position).length)) : defaultCount;
      while (squad.filter((p) => p.primaryPosition === position).length < count) {
        const options = academy.squad.filter((p) => p.primaryPosition === position);
        const youth = options[squad.filter((p) => p.primaryPosition === position).length % options.length];
        squad.push({ ...youth, ...developed, nationality: nationality ?? youth.nationality, id: `${team.id}-youth-${career.season + 1}-${++youthIndex}`, age: 18, currentTeamId: team.id, contract: { salary: Math.round(youth.contract!.salary * 0.6), yearsRemaining: 3 } });
      }
    }
    while (squad.length < 18) {
      const youth = academy.squad[youthIndex % academy.squad.length];
      squad.push({ ...youth, ...developed, nationality: nationality ?? youth.nationality, id: `${team.id}-youth-${career.season + 1}-${++youthIndex}`, age: 18, currentTeamId: team.id, potential: Math.min(90, youth.overall + 8), contract: { salary: Math.round(youth.contract!.salary * .6), yearsRemaining: 3 } });
    }
    const relative = performanceByClub.get(team.id);
    const change = career.settings ? Math.round((relative ?? 0) * 5) : team.id === career.selectedTeamId && row ? row.position <= 4 ? 3 : row.position > 16 ? -3 : 0 : 0;
    const background = career.settings && relative === undefined;
    const definition = background && !isLocalClub(team) ? leagueDefinition(team.leagueId === spanishReserveId ? 'ESP-3' : team.leagueId) : undefined;
    const weekly = definition ? sponsorWeekly(career, team) + (team.leagueId === spanishReserveId ? spanishReserveIncome(team)
      : team.stadium.capacity * .65 * team.stadium.ticketPrice * config.netGateShare / 2)
      - team.payroll / 4 - team.stadium.capacity * config.stadiumCostPerSeat : 0;
    return { ...team, squad, payroll: payroll({ ...team, squad }),
      budget: team.budget + (definition ? Math.round(weekly * (team.leagueId === spanishReserveId ? 26 : fixtureCount(definition) * 2 / definition.participants)) : 0),
      reputation: Math.max(1, Math.min(99, team.reputation + change)) };
  });
  return { updated, released, news };
}
