import { create } from 'zustand';
import type { PlayerPosition } from '../../engine/models';

export interface MarketDraft {
  playerId: string;
  teamId: string;
  kind: 'buy' | 'loan';
  offer: number;
  salary: number;
  years: number;
  season: number;
  round: number;
}

export const initialMarketFilters = {
  marketPosition: 'all' as PlayerPosition | 'all', marketSearch: '', marketSource: 'market',
  marketAge: 'all', marketClub: 'all',
  marketCountry: 'all', marketLeague: 'all', marketStrength: 0, marketMaxValue: 0, marketAvailable: false, marketProspects: false,
  marketMaxStrength: 0, marketMinValue: 0, marketContract: 'all',
};
export const initialUiPreferences = {
  ...initialMarketFilters,
  marketSelected: null as string | null, marketDraft: null as MarketDraft | null,
  squadPosition: 'all' as PlayerPosition | 'all', compareLeft: '', compareRight: '', compareSearch: '',
  squadSelected: null as string | null, calendarOnlyMine: true,
};
export const useUiStore = create(() => ({ ...initialUiPreferences }));
export const resetUiPreferences = () => useUiStore.setState({ ...initialUiPreferences });
