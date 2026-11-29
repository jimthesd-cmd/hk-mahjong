import type { Action, GameState } from './game';
import { sameTile, type Seat } from './tiles';

type Difficulty = '容易' | '普通' | '困難';
const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length)];

export function chooseTurnAction(state: GameState, seat: Seat, rng: () => number = Math.random,
  difficulty: Difficulty = '容易'): Action {
  if (difficulty !== '容易') throw new Error('Difficulty is not implemented');
  const pending = state.pending;
  if ((pending.kind !== 'turn' && pending.kind !== 'flower') || pending.seat !== seat) {
    throw new Error('No turn for this seat');
  }
  if (pending.kind === 'flower' || pending.canSelfDraw) return { type: 'win' };
  if (pending.concealedKongs.length && rng() < 0.15) {
    return { type: 'concealedKong', tile: pick(pending.concealedKongs, rng) };
  }
  if (pending.addedKongs.length && rng() < 0.15) {
    return { type: 'addedKong', tile: pick(pending.addedKongs, rng) };
  }
  const tiles = state.players[seat].tiles;
  const isolated = tiles.filter((tile, index) => !tiles.some((other, otherIndex) =>
    otherIndex !== index && (sameTile(tile, other) ||
      (tile.kind === 'suit' && other.kind === 'suit' && tile.suit === other.suit &&
        Math.abs(tile.rank - other.rank) <= 2))));
  return { type: 'discard', tile: pick(isolated.length ? isolated : tiles, rng) };
}

export function chooseClaim(state: GameState, seat: Seat, rng: () => number = Math.random,
  difficulty: Difficulty = '容易'): Action {
  if (difficulty !== '容易') throw new Error('Difficulty is not implemented');
  const pending = state.pending;
  if (pending.kind !== 'claim' || pending.seat !== seat) throw new Error('No claim for this seat');
  if (pending.options.includes('win')) return { type: 'win' };
  const claims = pending.options.filter(option => option !== 'win' && option !== 'pass');
  if (claims.length && rng() < 0.15) {
    const claim = pick(claims, rng);
    return claim === 'chow' ? { type: 'chow', option: Math.floor(rng() * pending.chowOptions.length) }
      : { type: claim };
  }
  return { type: 'pass' };
}
