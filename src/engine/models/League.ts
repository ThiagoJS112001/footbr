import type { Match } from './Match';
import type { Team } from './Team';
import type { Tiebreak } from '../career/leagueCatalog';

export interface LeagueRound {
  round: number;
  day?: number;
  matches: Match[];
}

export interface LeagueStanding {
  teamId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  position: number;
  qualified: boolean;
  relegated: boolean;
}

export interface LeagueRules {
  promotionSpots: number;
  qualificationSpots: number;
  relegationSpots: number;
  tiebreaks?: readonly Tiebreak[];
}

export interface League {
  competitionId?: string;
  id: string;
  name: string;
  teams: Team[];
  schedule: LeagueRound[];
  standings: LeagueStanding[];
  rules: LeagueRules;
}
