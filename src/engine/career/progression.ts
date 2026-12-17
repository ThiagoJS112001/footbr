import type { Lineup } from '../models';
import { autoPickLineup, LineupUnavailableError, playRound } from '../league';
import { maxReserves } from '../league/lineup';
import { completeRoundSession, finishRound, startRound } from '../league/season';
import type { RoundSession } from '../league/season';
import type { Career } from './career';
import { careerLeaguesComplete, leagueSeed, localWeeklyAccounts, nextSeason, seasonSeed, settleLeagueRound, settleRound } from './career';
import { allCups, competitionTeams, dueCupRound, finishCupRound, managedCup, resolveBackgroundCup, startCupRound } from './cup';
import { boardReviewDue, evaluateBoard } from './board';
import { processAiMarket } from './market';
import { arrangeDivisions, completedRounds, ownTeam, worldLeagues } from './world';
import { matchInsights } from './insights';
import { recordMatchStories, rivalryBetween } from './stories';
import { coachOf, coachSalaryExpense, coachSuspended, cupTitlesEarned, progressCoach, recordCoachMatch, setCoach } from './coach';
import { processAiYouth } from './youthMarket';
import { sponsorWeekly } from './sponsors';
import { captureAwardsContext, completeSeasonAwards, noteManagedCoach } from './awards';
import { advanceCalendar, nextManagedDate } from './internationalCalendar';
import { simulationConfig } from '../simulation/config';
import { careerSeasonEnd } from './leagueCatalog';
import { isLocalClub } from './brazil';
import { fixturePhase, leagueChampions, regularPhaseRounds, spanishPhase } from '../league/phases';
import { spanishLeagueIncome } from './spainRules';

export const cupKinds = ['state', 'cup', 'continental', 'continental-secondary'] as const;
export type Competition = 'league' | typeof cupKinds[number];
export function nextCupEvent(career: Career) {
  for (const kind of cupKinds) {
    const cup = managedCup(career, kind);
    const round = cup && dueCupRound(career, cup);
    if (cup && round && round.matches.some((m) => m.homeTeamId === career.selectedTeamId || m.awayTeamId === career.selectedTeamId)) return { kind, cup, round };
  }
}
export const nextCompetition = (career: Career): Competition => nextCupEvent(career)?.kind ?? 'league';
export const seasonComplete = (career: Career) => careerLeaguesComplete(career)
  && allCups(career).every((cup) => cup.status === 'deferred' || !!cup.championId)
  && (!career.settings?.pyramidVersion && !career.settings?.spainYear || career.settings.day === careerSeasonEnd(career.settings, career.season));

export function nextManagedMatch(career: Career) {
  const date = career.settings ? nextManagedDate(career) : undefined;
  const cup = date?.cup ? { cup: date.cup, round: date.round, kind: cupKinds.find((kind) => managedCup(career, kind)?.id === date.cup!.id)! }
    : nextCupEvent(career);
  const round = date?.round ?? cup?.round ?? (career.settings?.pyramidVersion || career.settings?.spainYear ? undefined
    : career.league.schedule.find((stage) => stage.matches.some((match) => match.status !== 'finished')));
  const teamId = career.selectedTeamId;
  const match = round?.matches.find((item) => item.status !== 'finished' && (item.homeTeamId === teamId || item.awayTeamId === teamId));
  const opponentId = match && (match.homeTeamId === teamId ? match.awayTeamId : match.homeTeamId);
  return { cup, round, opponentId };
}

export function upcomingDecision(career: Career): string | null {
  if (career.systems.board.status === 'dismissed') return 'Escolha um novo clube na Diretoria.';
  if (coachSuspended(career)) return 'Cumpra a suspensão em Minha Carreira.';
  if (seasonComplete(career)) return 'Temporada concluída.';
  if (hasLineupAbsences(career)) return 'Revise os desfalques na escalação antes da próxima partida.';
  if (career.systems.offers.some((offer) => offer.status === 'pending')) return 'Confira as propostas pendentes no Mercado.';
  const { cup, round, opponentId } = nextManagedMatch(career);
  if (opponentId && rivalryBetween(career, career.selectedTeamId!, opponentId)) return 'Clássico à frente. Prepare a escalação.';
  if (cup) return `Próximo compromisso pela ${cup.cup.name}. Prepare a escalação.`;
  if (round && round.round <= regularPhaseRounds(career.league) && boardReviewDue(career, round.round)) return `A Diretoria avalia seu trabalho após a rodada ${round.round}.`;
  return null;
}
export function hasLineupAbsences(career: Career): boolean {
  const { lineup } = career;
  return !!lineup && ownTeam(career).squad.some((p) => (p.injury || p.discipline.suspendedMatches)
    && (lineup.starterIds.includes(p.id) || lineup.substituteIds.includes(p.id)));
}
export function repairLineup(career: Career, preferred?: Lineup | null): Career {
  try {
    const team = ownTeam(career);
    const lineup = autoPickLineup(team, preferred ?? undefined, !preferred);
    if (preferred) {
      const available = new Set(team.squad.filter((player) => !player.injury && !player.discipline.suspendedMatches).map((player) => player.id));
      lineup.substituteIds = [...new Set([...preferred.substituteIds, ...preferred.starterIds])]
        .filter((id) => available.has(id) && !lineup.starterIds.includes(id)).slice(0, maxReserves);
    }
    return { ...career, lineup };
  } catch (error) { if (error instanceof LineupUnavailableError) return { ...career, lineup: null }; throw error; }
}
export function startCareerEvent(career: Career, lineup: Lineup | null, compactRivals = !!career.settings): { competition: Competition; session: RoundSession } {
  if (career.systems.board.status === 'dismissed') throw new Error('Seu vínculo foi encerrado. Escolha uma proposta na Diretoria para continuar.');
  if (coachSuspended(career)) throw new Error('Cumpra a suspensão avançando uma semana em Minha Carreira.');
  const competition = nextCompetition(career);
  const session = competition !== 'league' ? startCupRound(career, lineup, {}, managedCup(career, competition), compactRivals) : startRound(career.league, leagueSeed(career, career.league), lineup ? { [career.selectedTeamId!]: lineup } : {},
    simulationConfig, compactRivals ? career.selectedTeamId! : undefined);
  return { competition, session };
}
export function finishCareerEvent(career: Career, competition: Competition, session: RoundSession): Career {
  career = captureAwardsContext(setCoach(career, coachOf(career)));
  const coachName = coachOf(career).name;
  const previous = career.league.standings.find((r) => r.teamId === career.selectedTeamId)!;
  const beforeBalance = ownTeam(career).budget;
  let next: Career;
  if (competition !== 'league') next = finishCupRound(career, session, managedCup(career, competition), coachName);
  else {
    const result = finishRound(career.league, session);
    const league = { ...result, schedule: result.schedule.map((round) => round.round === session.round
      ? { ...round, matches: round.matches.map((match) => noteManagedCoach(match, career.selectedTeamId, coachName)) } : round) };
    if (career.settings) next = settleLeagueRound({ ...career, league }, league, session.round);
    else {
      const divisions = worldLeagues(career).map((division) => division === career.league ? league : playRound(division, seasonSeed(career)));
      next = settleRound({ ...career, ...arrangeDivisions(divisions, league) }, session.round);
      next = resolveBackgroundCup(next);
      if (session.round < career.league.schedule.length) next = processAiYouth(processAiMarket(next, session.round + 1), session.round + 1);
    }
  }
  next = resolveBackgroundCup(next);
  if (!career.settings) next = recordFinishedStories(career, next);
  const cup = competition === 'league' ? undefined : managedCup(next, competition);
  const stage = cup?.rounds.find((round) => round.round === session.round);
  const matches = stage?.matches ?? next.league.schedule.find((r) => r.round === session.round)!.matches;
  const match = matches.find((m) => m.homeTeamId === career.selectedTeamId || m.awayTeamId === career.selectedTeamId);
  if (career.settings && match) next = recordMatchStories(career, next, match, competition === 'league' ? 'league' : 'cup', session.round);
  const titleRound = next.league.phases?.kind === 'BR-B' || spanishPhase(next.league) ? regularPhaseRounds(next.league) : next.league.schedule.length;
  const leagueTitle = career.settings && competition === 'league' && session.round === titleRound
    && leagueChampions(next.league).includes(career.selectedTeamId!) ? next.league.name : undefined;
  next = recordCoachMatch(next, match, leagueTitle ?? cupTitlesEarned(career, next));
  if (competition === 'league' && session.round <= regularPhaseRounds(next.league)) next = evaluateBoard(progressCoach(career, next), session.round);
  const team = ownTeam(next);
  const row = next.league.standings.find((r) => r.teamId === career.selectedTeamId)!;
  const name = (id: string) => competitionTeams(next).find((t) => t.id === id)!.name;
  const result = match ? `${name(match.homeTeamId)} ${match.score!.home}–${match.score!.away} ${name(match.awayTeamId)}${match.penalties ? ` (pênaltis ${match.penalties.home}–${match.penalties.away})` : ''}` : 'Seu clube folgou nesta rodada.';
  const leagueRound = competition === 'league' ? next.league.schedule[session.round - 1] : undefined;
  const phase = leagueRound && match ? fixturePhase(leagueRound, match) : undefined;
  const title = stage ? (cup!.weeks ? cup!.name + ' · ' + stage.name : stage.name)
    : phase ? `${phase} · ${leagueRound?.leg === 1 ? 'Ida' : leagueRound?.leg === 2 ? 'Volta' : `Rodada ${session.round}`}` : `Rodada ${session.round}`;
  const summary = { competition, round: session.round, teamId: team.id, title, result, position: row.position, positionChange: previous.position - row.position, points: row.points,
    moneyChange: team.budget - beforeBalance, absences: team.squad.filter((p) => p.injury || p.discipline.suspendedMatches).map((p) => `${p.name}: ${p.injury ? `${p.injury.remainingDays} dias de lesão` : `${p.discipline.suspendedMatches} jogo(s) de suspensão`}`), notes: match ? matchInsights(match, team.id) : [] };
  return completeSeasonAwards({ ...next, lineup: next.systems.board.status === 'dismissed' ? null : career.lineup, systems: { ...next.systems, lastSummary: summary }, news: [`${title}: ${result}`, ...next.news].slice(0, 20) });
}
function recordFinishedStories(before: Career, next: Career): Career {
  const previouslyFinished = new Set([...worldLeagues(before).flatMap((league) => league.schedule), ...allCups(before).flatMap((cup) => cup.rounds)].flatMap((r) => r.matches).filter((m) => m.status === 'finished').map((m) => m.id));
  const newlyFinished = [...worldLeagues(next).flatMap((l) => l.schedule.flatMap((r) => r.matches.map((m) => ({ match: m, round: r.round, competition: 'league' as const })))),
    ...allCups(next).flatMap((cup) => cup.rounds).flatMap((r) => r.matches.map((m) => ({ match: m, round: r.round, competition: 'cup' as const })))].filter(({ match: m }) => m.status === 'finished' && !previouslyFinished.has(m.id));
  for (const event of newlyFinished) next = recordMatchStories(before, next, event.match, event.competition, event.round);
  return next;
}

export function advanceCoachWeek(career: Career): Career {
  const unemployed = career.systems.board.status === 'dismissed';
  if (!unemployed && !coachSuspended(career)) throw new Error('Avance pelo calendário do seu clube.');
  if (career.settings) return seasonComplete(career) ? nextSeason(career, unemployed)
    : completeSeasonAwards(advanceCalendar(career, career.settings.day + 7, unemployed));
  const ready = resolveBackgroundCup(career, true);
  if (seasonComplete(ready)) {
    const completed = completeSeasonAwards(recordFinishedStories(career, ready));
    return seasonComplete(career) ? nextSeason(completed, unemployed) : completed;
  }
  const divisions = worldLeagues(ready).map((league) => playRound(league, seasonSeed(ready)));
  const round = completedRounds(ready) + 1;
  let next = settleRound({ ...ready, ...arrangeDivisions(divisions, divisions[0]) }, round);
  next = resolveBackgroundCup(next, true);
  if (round < next.league.schedule.length) next = processAiYouth(processAiMarket(next, round + 1), round + 1);
  return completeSeasonAwards(progressCoach(career, recordFinishedStories(career, next)));
}
export function simulateCareerEvent(career: Career, lineup: Lineup | null): { career: Career; competition: Competition; round: number } {
  if (career.settings) {
    if (career.systems.board.status === 'dismissed' || coachSuspended(career)) throw new Error('Avance uma semana em Minha Carreira.');
    career = advanceCalendar(career);
    if (seasonComplete(career) || career.systems.board.status === 'dismissed' || coachSuspended(career)) {
      return { career: completeSeasonAwards(career), competition: 'league', round: completedRounds(career) };
    }
    lineup = repairLineup(career, lineup).lineup;
  }
  const { competition, session } = startCareerEvent(career, lineup);
  const finished = completeRoundSession(session);
  return { career: finishCareerEvent({ ...career, lineup }, competition, finished), competition, round: finished.round };
}
export function financeForecast(career: Career) {
  const team = ownTeam(career);
  const entries = career.finances.filter((e) => e.season === career.season && (!e.teamId || e.teamId === team.id));
  const paidWeeks = entries.filter((e) => e.description === 'Patrocínio semanal').length;
  const operating = entries.filter((e) => e.description !== coachSalaryExpense && /Bilheteria líquida|Patrocínio semanal|Salários|Manutenção|Juros|Receita da liga/.test(e.description))
    .reduce((s, e) => s + e.amount, 0);
  const coachWeekly = career.systems.board.status === 'active' ? coachOf(career).salary : 0;
  const weekly = (isLocalClub(team) ? localWeeklyAccounts(career, team).reduce((sum, [, amount]) => sum + amount, 0)
    : paidWeeks ? operating / paidWeeks : sponsorWeekly(career, team) + (spanishPhase(career.league) ? spanishLeagueIncome[career.league.id] : 0) + team.stadium.capacity * .7 * team.stadium.ticketPrice * .2 / 2
    - team.payroll / 4 - team.stadium.capacity * 1.8) - coachWeekly;
  const salaryReserve = team.payroll * 2 + coachWeekly * 8;
  return { weekly: Math.round(weekly), fourWeeks: Math.round(team.budget + weekly * 4), coachWeekly, salaryReserve,
    spendingRoom: Math.max(0, team.budget - salaryReserve),
    note: paidWeeks ? 'Estimativa pela média das rodadas, com o salário semanal vigente da comissão técnica.' : 'Estimativa inicial com o salário semanal da comissão técnica. Público e desempenho podem alterar a receita.' };
}
