import type { Seat } from './tiles';

export const POINTS_BY_FAAN = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384] as const;

export function pointsForFaan(faan: number): number {
  return POINTS_BY_FAAN[faan];
}

/** A null discarder means self-draw; deltas are in seat order. */
export function settle(winner: Seat, discarder: Seat | null, faan: number): [number, number, number, number] {
  const deltas: [number, number, number, number] = [0, 0, 0, 0];
  const points = pointsForFaan(faan);
  if (discarder !== null) {
    deltas[discarder] -= points;
    deltas[winner] += points;
  } else {
    for (const seat of [0, 1, 2, 3] as const) {
      if (seat === winner) continue;
      deltas[seat] -= points / 2;
      deltas[winner] += points / 2;
    }
  }
  return deltas;
}
