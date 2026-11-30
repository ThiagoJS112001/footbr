import type { Player, PlayerPosition } from './Player.ts';

/** Linhas: posição natural. Colunas: posição ocupada. Valores em porcentagem. */
export const positionCompatibility: Record<PlayerPosition, Record<PlayerPosition, number>> = {
  //     GOL ZAG  LE  LD VOL  MC MEI  PE  PD ATA
  GK: { GK: 100, CB: 23, LB: 17, RB: 17, DM: 18, CM: 14, AM: 11, LW: 10, RW: 10, ST: 12 },
  CB: { GK: 15, CB: 100, LB: 82, RB: 82, DM: 92, CM: 78, AM: 55, LW: 49, RW: 49, ST: 50 },
  LB: { GK: 10, CB: 83, LB: 100, RB: 79, DM: 79, CM: 74, AM: 62, LW: 91, RW: 68, ST: 57 },
  RB: { GK: 10, CB: 83, LB: 79, RB: 100, DM: 79, CM: 74, AM: 62, LW: 68, RW: 91, ST: 57 },
  DM: { GK: 12, CB: 93, LB: 77, RB: 77, DM: 100, CM: 89, AM: 70, LW: 58, RW: 58, ST: 56 },
  CM: { GK: 9, CB: 68, LB: 72, RB: 72, DM: 88, CM: 100, AM: 91, LW: 75, RW: 75, ST: 72 },
  AM: { GK: 8, CB: 48, LB: 55, RB: 55, DM: 66, CM: 86, AM: 100, LW: 85, RW: 85, ST: 86 },
  LW: { GK: 8, CB: 40, LB: 55, RB: 45, DM: 52, CM: 71, AM: 85, LW: 100, RW: 90, ST: 88 },
  RW: { GK: 8, CB: 40, LB: 45, RB: 55, DM: 52, CM: 71, AM: 85, LW: 90, RW: 100, ST: 88 },
  ST: { GK: 7, CB: 48, LB: 48, RB: 48, DM: 51, CM: 68, AM: 81, LW: 84, RW: 84, ST: 100 },
};

export const adaptationThreshold = 70;

export function positionFit(player: Pick<Player, 'primaryPosition' | 'overall'>, position: PlayerPosition) {
  const compatibility = positionCompatibility[player.primaryPosition][position];
  return {
    compatibility,
    effective: player.overall * compatibility / 100,
    status: compatibility === 100 ? 'natural' : compatibility >= adaptationThreshold ? 'adapted' : 'risky',
  } as const;
}
