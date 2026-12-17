import type { Match } from './Match';
import type { Team } from './Team';
import type { PyramidVersion, TableTiebreak, Tiebreak } from '../career/leagueCatalog';

export interface LeagueRound {
  round: number;
  day?: number;
  matches: Match[];
  phase?: string;
  leg?: 1 | 2;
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
  tableTiebreak?: TableTiebreak;
}

export interface League {
  competitionId?: string;
  id: string;
  name: string;
  teams: Team[];
  schedule: LeagueRound[];
  standings: LeagueStanding[];
  rules: LeagueRules;
  phases?: LeaguePhases;
}

export interface LeagueGroup {
  id: string;
  teamIds: string[];
  advance: number;
  relegate: number;
}

export interface LeaguePhases {
  kind: 'BR-B' | 'BR-C-2027' | 'BR-C-grupos' | 'BR-D' | 'ESP-1' | 'ESP-2' | 'ESP-3';
  year: number;
  groups: LeagueGroup[];
  groupRounds: number;
  finalRound: number;
  version?: PyramidVersion;
  quadrangulars?: LeagueGroup[];
  promoted?: string[];
  relegated?: string[];
  guaranteed?: string[];
  dates?: number[];
  ineligible?: string[];
  administrative?: string[];
  playoffSeeds?: Record<string, number>;
}
