import type { Match, Team } from '../models';
import { createRng } from '../generators/random';

export function penaltyShootout(home: Team, away: Team, seed: number, doubleForfeit = false): Pick<Match, 'winnerTeamId' | 'penalties'> {
  const rng = createRng(seed);
  if (doubleForfeit) return { winnerTeamId: rng() < .5 ? home.id : away.id };
  const skill = (team: Team) => team.squad.reduce((sum, player) => sum + player.overall, 0) / team.squad.length;
  const advantage = Math.max(-.08, Math.min(.08, (skill(home) - skill(away)) * .002));
  const penalties = { home: 0, away: 0 };
  const kick = () => {
    if (rng() < .75 + advantage) penalties.home++;
    if (rng() < .75 - advantage) penalties.away++;
  };
  for (let i = 0; i < 5; i++) kick();
  for (let i = 0; penalties.home === penalties.away && i < 20; i++) kick();
  if (penalties.home === penalties.away) {
    if (rng() < .5 + advantage) penalties.home++;
    else penalties.away++;
  }
  return { penalties, winnerTeamId: penalties.home > penalties.away ? home.id : away.id };
}
