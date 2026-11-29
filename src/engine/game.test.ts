import { expect, it } from 'vitest';
import { chooseClaim, chooseTurnAction } from './ai';
import { act, newHand, nextHand, type GameState, type HandResult } from './game';
import type { ScoringSettings } from './scoring';
import { buildTileSet, tileName, type PlayTile, type Rank, type Seat, type Suit } from './tiles';
import { Wall } from './wall';

const settings: ScoringSettings = { minFaan: 3, faanCap: 10, sevenPairs: false, flowersOn: true };
function seeded(seed: number): () => number {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const tile = (rank: Rank, suit: Suit = 'bamboo'): PlayTile => ({ kind: 'suit', suit, rank });
const suited = (ranks: Rank[], suit: Suit): PlayTile[] => ranks.map(rank => tile(rank, suit));

function constructed(addedKongs: PlayTile[] = []): GameState {
  const state = newHand({ dealer: 0, roundWind: 'east', settings: { ...settings, flowersOn: false, minFaan: 0 }, rng: seeded(1) });
  for (const player of state.players) {
    player.tiles = [];
    player.flowers = [];
    player.melds = [];
    player.discards = [];
  }
  state.wall = new Wall(buildTileSet(false), () => 0.999999);
  state.drawnTile = null;
  state.turnContext = {};
  state.pending = { kind: 'turn', seat: 0, canSelfDraw: false, concealedKongs: [], addedKongs, canFlowerWin: false };
  return state;
}

function heldTiles(state: GameState): number {
  return state.players.reduce((sum, player) => sum + player.tiles.length + player.flowers.length +
    player.discards.length + player.melds.reduce((count, meld) => count + meld.tiles.length, 0), 0);
}

it('plays four easy AIs to handOver for 200 seeds with balanced payments and conserved tiles', () => {
  for (let seed = 0; seed < 200; seed++) {
    const rng = seeded(seed);
    const handSettings = { ...settings, flowersOn: seed % 2 === 0, sevenPairs: seed % 3 === 0 };
    const dealer = (seed % 4) as Seat;
    const state = newHand({ dealer, roundWind: 'east', settings: handSettings, rng });
    expect(state.players.map(player => player.wind)).toEqual(
      [0, 1, 2, 3].map(seat => ['east', 'south', 'west', 'north'][(seat - dealer + 4) % 4]));
    let decisions = 0;
    const count = handSettings.flowersOn ? 144 : 136;
    while (state.pending.kind !== 'handOver') {
      expect(heldTiles(state) + state.wall.remaining).toBe(count);
      if (++decisions > 2000) throw new Error(`Hand failed to end: seed ${seed}`);
      const pending = state.pending;
      act(state, pending.seat, pending.kind === 'claim'
        ? chooseClaim(state, pending.seat, rng) : chooseTurnAction(state, pending.seat, rng));
    }
    expect(state.pending.result.payments.reduce((sum, amount) => sum + amount, 0)).toBe(0);
    expect(heldTiles(state) + state.wall.remaining).toBe(count);
    const all = state.players.flatMap(player => [
      ...player.tiles, ...player.flowers, ...player.discards, ...player.melds.flatMap(meld => [...meld.tiles]),
    ]);
    while (state.wall.remaining) all.push(state.wall.draw()!);
    expect(all.map(tileName).sort()).toEqual(buildTileSet(handSettings.flowersOn).map(tileName).sort());
  }
}, 20000);

it('collects every claim before resolving pung above chow, with no draw for the claimant', () => {
  const state = constructed();
  const discarded = tile(3);
  state.players[0].tiles = [discarded];
  state.players[1].tiles = [tile(1), tile(2)];
  state.players[2].tiles = [tile(3), tile(3)];
  const remaining = state.wall.remaining;
  act(state, 0, { type: 'discard', tile: discarded });
  expect(state.pending).toMatchObject({ kind: 'claim', seat: 1, options: ['chow', 'pass'] });
  act(state, 1, { type: 'chow', option: 0 });
  expect(state.pending).toMatchObject({ kind: 'claim', seat: 2, options: ['pung', 'pass'] });
  act(state, 2, { type: 'pung' });
  expect(state.players[2].melds).toHaveLength(0);
  expect(state.pending).toMatchObject({ kind: 'claim', seat: 3 });
  act(state, 3, { type: 'pass' });
  expect(state.pending).toMatchObject({ kind: 'turn', seat: 2, canSelfDraw: false });
  expect(state.players[2].melds).toEqual([{ kind: 'pung', tiles: [discarded, discarded, discarded] }]);
  expect(state.players[2].tiles).toHaveLength(0);
  expect(state.players[1].tiles).toHaveLength(2);
  expect(state.players[0].discards).toHaveLength(0);
  expect(state.wall.remaining).toBe(remaining);
});

it('allows an added kong to be robbed and flags the winner 搶槓糊', () => {
  const added = tile(5);
  const state = constructed([added]);
  state.players[0].tiles = [added];
  state.players[0].melds = [{ kind: 'pung', tiles: [added, added, added] }];
  state.players[1].tiles = [
    ...suited([1, 2, 3, 4, 5, 6], 'characters'), ...suited([7, 8, 9], 'dots'),
    tile(2), tile(2), tile(2), tile(5),
  ];
  const remaining = state.wall.remaining;
  act(state, 0, { type: 'addedKong', tile: added });
  expect(state.pending).toMatchObject({ kind: 'claim', seat: 1, options: ['win', 'pass'] });
  expect(chooseClaim(state, 1, () => 0.99)).toEqual({ type: 'win' });
  act(state, 1, { type: 'win' });
  act(state, 2, { type: 'pass' });
  act(state, 3, { type: 'pass' });
  expect(state.pending.kind).toBe('handOver');
  if (state.pending.kind !== 'handOver') throw new Error('Expected handOver');
  const result = state.pending.result;
  expect(result).toMatchObject({ winner: 1, discarder: 0, context: { robbingKong: true, claimedTileCompletesPair: true } });
  expect(result.items).toContainEqual({ name: '搶槓糊', faan: 1 });
  expect(result.payments.reduce((sum, amount) => sum + amount, 0)).toBe(0);
  expect(result.tiles).toHaveLength(14);
  expect(state.players[0].melds[0].kind).toBe('pung');
  expect(state.players[0].tiles).toHaveLength(0);
  expect(state.wall.remaining).toBe(remaining);
});

it('keeps the dealer on wins/draws and rotates the dealer and round wind after other wins', () => {
  const result = (winner: Seat | null, roundStartDealer: Seat = 0): Pick<HandResult, 'winner' | 'roundStartDealer'> =>
    ({ winner, roundStartDealer });
  expect(nextHand(result(2), 2, 'east')).toEqual({ dealer: 2, roundWind: 'east', roundStartDealer: 0 });
  expect(nextHand(result(null), 3, 'east')).toEqual({ dealer: 3, roundWind: 'east', roundStartDealer: 0 });
  expect(nextHand(result(2), 0, 'east')).toEqual({ dealer: 1, roundWind: 'east', roundStartDealer: 0 });
  for (const [current, next] of [['east', 'south'], ['south', 'west'], ['west', 'north'], ['north', 'east']] as const) {
    expect(nextHand(result(1), 3, current)).toEqual({ dealer: 0, roundWind: next, roundStartDealer: 0 });
  }
  expect(nextHand(result(0, 2), 1, 'west')).toEqual({ dealer: 2, roundWind: 'north', roundStartDealer: 2 });
  expect(nextHand(result(0, 2), 3, 'west')).toEqual({ dealer: 0, roundWind: 'west', roundStartDealer: 2 });
});
