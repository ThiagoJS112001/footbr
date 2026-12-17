import type { Player } from './Player';
import type { Tactic } from './Tactic';
import type { ClubFacts, ImportedIdentity } from '../../data/catalog';
import type { ClubProfile } from './personality';
import type { CountryId } from '../career/leagueCatalog';

export interface Stadium {
  capacity: number;
  ticketPrice: number;
  name?: string;
}

export interface Team {
  countryId?: CountryId;
  leagueId?: string;
  parentClubId?: string;
  latitude?: number;
  longitude?: number;
  profile?: ClubProfile;
  identity?: ImportedIdentity<ClubFacts>;
  id: string;
  name: string;
  city: string;
  state?: string;
  region?: string;
  division: number;
  squad: Player[];
  budget: number;
  payroll: number;
  /** Escala de 0 a 100. */
  reputation: number;
  stadium: Stadium;
  defaultTactic: Tactic;
}
