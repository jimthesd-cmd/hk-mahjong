import { describe, expect, it } from 'vitest';
import { pointsForFaan, settle } from './payment';
import type { Seat } from './tiles';

const table = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384];

describe('payment', () => {
  it.each(table.map((points, faan) => [faan, points]))('maps %i faan to %i points', (faan, points) => {
    expect(pointsForFaan(faan)).toBe(points);
  });

  it('charges the discarder alone and credits the winner', () => {
    expect(settle(2, 0, 3)).toEqual([-8, 0, 8, 0]);
    expect(settle(1, 3, 13)).toEqual([0, 384, 0, -384]);
  });

  it('charges each opponent half on self-draw, including half points at zero faan', () => {
    expect(settle(1, null, 3)).toEqual([-4, 12, -4, -4]);
    expect(settle(0, null, 0)).toEqual([1.5, -0.5, -0.5, -0.5]);
    expect(settle(3, null, 13)).toEqual([-192, -192, -192, 576]);
  });

  it('balances every faan and winner/discarder combination', () => {
    for (const faan of table.keys()) {
      for (const winner of [0, 1, 2, 3] as const) {
        for (const discarder of [null, 0, 1, 2, 3] as const) {
          if (discarder === winner) continue;
          const deltas = settle(winner, discarder as Seat | null, faan);
          expect(deltas.reduce((sum, delta) => sum + delta, 0)).toBe(0);
          expect(deltas[winner]).toBe(table[faan] * (discarder === null ? 1.5 : 1));
          for (const seat of [0, 1, 2, 3] as const) {
            if (seat === winner) continue;
            expect(deltas[seat]).toBe(discarder === null ? -table[faan] / 2 : seat === discarder ? -table[faan] : 0);
          }
        }
      }
    }
  });
});
