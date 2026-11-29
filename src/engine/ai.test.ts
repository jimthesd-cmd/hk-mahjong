import { expect, it } from 'vitest';
import { chooseClaim, chooseTurnAction } from './ai';
import { act, newHand, type HandResult } from './game';
import type { Seat } from './tiles';

function seeded(seed: number): () => number {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function simulate(seed: number, hard: boolean): HandResult {
  const rng = seeded(seed);
  const state = newHand({ dealer: (seed % 4) as Seat, roundWind: 'east', rng,
    settings: { minFaan: 3, faanCap: 10, flowersOn: true, sevenPairs: false } });
  let decisions = 0;
  while (state.pending.kind !== 'handOver') {
    if (++decisions > 2000) throw new Error(`Hand failed to end: seed ${seed}`);
    const pending = state.pending;
    const difficulty = hard && pending.seat === 0 ? '困難' : '普通';
    act(state, pending.seat, pending.kind === 'claim'
      ? chooseClaim(state, pending.seat, rng, difficulty)
      : chooseTurnAction(state, pending.seat, rng, difficulty));
  }
  return state.pending.result;
}

let normalWinRate = 0;
it('普通 wins at least 40% of 200 seeded hands at minimum 3 faan', () => {
  let wins = 0;
  for (let seed = 0; seed < 200; seed++) if (simulate(seed, false).winner !== null) wins++;
  normalWinRate = wins / 200;
  console.log(`普通: ${wins}/200 wins (${(100 * normalWinRate).toFixed(2)}%)`);
  expect(normalWinRate).toBeGreaterThanOrEqual(0.4);
}, 20000);

it('困難 deals into wins less often than the average 普通 seat over 300 seeded hands', context => {
  if (normalWinRate < 0.4) context.skip();
  let hardDealIns = 0;
  let normalDealIns = 0;
  for (let seed = 0; seed < 300; seed++) {
    const result = simulate(seed, true);
    if (result.discarder === 0) hardDealIns++;
    else if (result.discarder !== null) normalDealIns++;
  }
  const hardRate = hardDealIns / 300;
  const normalRate = normalDealIns / 900;
  console.log(`Deal-ins: 困難 ${hardDealIns}/300 (${(100 * hardRate).toFixed(2)}%); ` +
    `average 普通 ${normalDealIns}/900 (${(100 * normalRate).toFixed(2)}%)`);
  expect(hardRate).toBeLessThan(normalRate);
}, 20000);
