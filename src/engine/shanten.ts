import type { WinOptions } from './hand';
import { type PlayTile } from './tiles';

/** Index in PLAY_TILES order, without comparing translated tile names. */
export function tileIndex(tile: PlayTile): number {
  if (tile.kind === 'suit') return (tile.suit === 'characters' ? 0 : tile.suit === 'dots' ? 9 : 18) + tile.rank - 1;
  if (tile.kind === 'wind') return tile.wind === 'east' ? 27 : tile.wind === 'south' ? 28 : tile.wind === 'west' ? 29 : 30;
  return tile.dragon === 'red' ? 31 : tile.dragon === 'green' ? 32 : 33;
}

// For each group: complete sets, incomplete sets, and whether the head is reserved.
type Shape = readonly [number, number, number];
const shapeCache = [new Map<number, Shape[]>(), new Map<number, Shape[]>()];

function shapes(counts: number[], sequences: boolean): Shape[] {
  const key = counts.reduce((key, count) => key * 5 + count, 0);
  const cache = shapeCache[sequences ? 1 : 0];
  const cached = cache.get(key);
  if (cached) return cached;
  const index = counts.findIndex(count => count > 0);
  if (index === -1) return [[0, 0, 0]];
  const best = new Map<number, Shape>();
  function take(indices: number[], sets: number, partial: number, head: number): void {
    for (const i of indices) counts[i]--;
    for (const [m, t, p] of shapes(counts, sequences)) {
      if (p + head > 1 || m + sets > 4) continue;
      const shape: Shape = [m + sets, Math.min(4, t + partial), p + head];
      const slot = shape[0] * 2 + shape[2];
      if (!best.has(slot) || best.get(slot)![1] < shape[1]) best.set(slot, shape);
    }
    for (const i of indices) counts[i]++;
  }
  take([index], 0, 0, 0);
  if (counts[index] >= 3) take([index, index, index], 1, 0, 0);
  if (counts[index] >= 2) {
    take([index, index], 0, 1, 0);
    take([index, index], 0, 0, 1);
  }
  if (sequences) {
    if (index < 7 && counts[index + 1] && counts[index + 2]) take([index, index + 1, index + 2], 1, 0, 0);
    if (index < 8 && counts[index + 1]) take([index, index + 1], 0, 1, 0);
    if (index < 7 && counts[index + 2]) take([index, index + 2], 0, 1, 0);
  }
  const result = [...best.values()];
  cache.set(key, result);
  return result;
}

/** Standard hand distance; pungsOnly constrains the target to 對對糊. */
export function standardShanten(tiles: readonly PlayTile[], declaredMelds = 0, pungsOnly = false): number {
  const keys = [0, 0, 0, 0];
  for (const tile of tiles) {
    const index = tileIndex(tile);
    keys[Math.floor(index / 9)] += weights[index % 9];
  }
  return standardFromKeys(keys, declaredMelds, pungsOnly);
}

const weights = [390625, 78125, 15625, 3125, 625, 125, 25, 5, 1];

function standardFromKeys(keys: number[], declaredMelds: number, pungsOnly = false): number {
  let combined = new Int8Array(10).fill(-1);
  let next = new Int8Array(10);
  combined[declaredMelds * 2] = 0;
  for (let part = 0; part < 4; part++) {
    if (!keys[part]) continue;
    const sequences = !pungsOnly && part < 3;
    const cache = shapeCache[sequences ? 1 : 0];
    let group = cache.get(keys[part]);
    if (!group) {
      const counts = weights.map(weight => Math.floor(keys[part] / weight) % 5);
      group = shapes(counts, sequences);
    }
    next.fill(-1);
    for (let slot = 0; slot < 10; slot++) {
      if (combined[slot] < 0) continue;
      const m = slot >> 1;
      const p = slot & 1;
      for (const [gm, gt, gp] of group) {
        if (m + gm > 4 || p + gp > 1) continue;
        const target = (m + gm) * 2 + p + gp;
        next[target] = Math.max(next[target], Math.min(4, combined[slot] + gt));
      }
    }
    [combined, next] = [next, combined];
  }
  let result = 8;
  for (let slot = 0; slot < 10; slot++) {
    if (combined[slot] < 0) continue;
    const m = slot >> 1;
    result = Math.min(result, 8 - 2 * m - Math.min(combined[slot], 4 - m) - (slot & 1));
  }
  return result;
}

/** -1 = complete, 0 = ready; special hands require no declared melds. */
export function shanten(tiles: readonly PlayTile[], declaredMelds = 0, options: WinOptions = {}): number {
  if (declaredMelds !== 0) return standardShanten(tiles, declaredMelds);
  const counts = Array<number>(34).fill(0);
  const keys = [0, 0, 0, 0];
  for (const tile of tiles) {
    const index = tileIndex(tile);
    counts[index]++;
    keys[Math.floor(index / 9)] += weights[index % 9];
  }
  let result = standardFromKeys(keys, declaredMelds);
  const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
  result = Math.min(result, 13 - orphans.filter(i => counts[i] > 0).length -
    Number(orphans.some(i => counts[i] >= 2)));
  if (options.sevenPairs) {
    const pairs = counts.filter(count => count >= 2).length;
    const distinct = counts.filter(count => count > 0).length;
    result = Math.min(result, 6 - pairs + Math.max(0, 7 - distinct));
  }
  return result;
}
