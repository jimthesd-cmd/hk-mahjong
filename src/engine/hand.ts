import { PLAY_TILES, sameTile, type PlayTile, type SuitedTile } from './tiles';

/** A sequence, triplet or quad; concealed defaults to false for declared sets. */
export type Meld =
  | { kind: 'chow'; tiles: readonly [SuitedTile, SuitedTile, SuitedTile]; concealed?: boolean }
  | { kind: 'pung'; tiles: readonly [PlayTile, PlayTile, PlayTile]; concealed?: boolean }
  | { kind: 'kong'; tiles: readonly [PlayTile, PlayTile, PlayTile, PlayTile]; concealed?: boolean };
/** Optional seven-pairs rule, off unless explicitly enabled. */
export interface WinOptions { sevenPairs?: boolean }
/** One complete interpretation of a winning hand, including declared sets. */
export type WinDecomposition =
  | { kind: 'standard'; sets: Meld[]; pair: readonly [PlayTile, PlayTile] }
  | { kind: 'thirteenOrphans'; pair: readonly [PlayTile, PlayTile] }
  | { kind: 'sevenPairs'; pairs: (readonly [PlayTile, PlayTile])[] };
/** Source of the fourth tile when checking a kong. */
export type KongKind = 'exposed' | 'concealed' | 'added';

function countsOf(tiles: readonly PlayTile[]): number[] {
  const counts = Array<number>(34).fill(0);
  for (const tile of tiles) counts[PLAY_TILES.findIndex(candidate => sameTile(candidate, tile))]++;
  return counts;
}

export function winningDecompositions(
  tiles: readonly PlayTile[],
  exposed: readonly Meld[] = [],
  options: WinOptions = {},
): WinDecomposition[] {
  if (exposed.length > 4 || tiles.length !== 14 - 3 * exposed.length) return [];
  if (countsOf([...tiles, ...exposed.flatMap(set => [...set.tiles])]).some(count => count > 4)) return [];
  const counts = countsOf(tiles);
  const results: WinDecomposition[] = [];

  if (exposed.length === 0) {
    const orphanIndices = PLAY_TILES.flatMap((tile, index) =>
      tile.kind !== 'suit' || tile.rank === 1 || tile.rank === 9 ? [index] : []);
    if (orphanIndices.every(index => counts[index] >= 1) &&
        counts.every((count, index) => count === 0 || orphanIndices.includes(index))) {
      const tile = PLAY_TILES[counts.findIndex(count => count === 2)];
      results.push({ kind: 'thirteenOrphans', pair: [tile, tile] });
    }
    if (options.sevenPairs && counts.filter(count => count === 2).length === 7) {
      results.push({
        kind: 'sevenPairs',
        pairs: PLAY_TILES.flatMap((tile, index) => counts[index] === 2 ? [[tile, tile] as const] : []),
      });
    }
  }

  function findSets(sets: Meld[], pair: readonly [PlayTile, PlayTile]): void {
    const index = counts.findIndex(count => count > 0);
    if (index === -1) {
      results.push({ kind: 'standard', sets: [...exposed, ...sets], pair });
      return;
    }
    const tile = PLAY_TILES[index];
    if (counts[index] >= 3) {
      counts[index] -= 3;
      findSets([...sets, { kind: 'pung', tiles: [tile, tile, tile], concealed: true }], pair);
      counts[index] += 3;
    }
    if (tile.kind === 'suit' && tile.rank <= 7 && counts[index + 1] > 0 && counts[index + 2] > 0) {
      counts[index]--;
      counts[index + 1]--;
      counts[index + 2]--;
      findSets([...sets, {
        kind: 'chow',
        tiles: [tile, PLAY_TILES[index + 1] as SuitedTile, PLAY_TILES[index + 2] as SuitedTile],
        concealed: true,
      }], pair);
      counts[index]++;
      counts[index + 1]++;
      counts[index + 2]++;
    }
  }

  for (let index = 0; index < counts.length; index++) {
    if (counts[index] < 2) continue;
    counts[index] -= 2;
    findSets([], [PLAY_TILES[index], PLAY_TILES[index]]);
    counts[index] += 2;
  }
  return results;
}

export function waits(
  tiles: readonly PlayTile[], exposed: readonly Meld[] = [], options: WinOptions = {},
): PlayTile[] {
  const counts = countsOf([...tiles, ...exposed.flatMap(set => [...set.tiles])]);
  return PLAY_TILES.filter((tile, index) => counts[index] < 4 &&
    winningDecompositions([...tiles, tile], exposed, options).length > 0);
}

export function canPung(tiles: readonly PlayTile[], tile: PlayTile): boolean {
  return tiles.filter(candidate => sameTile(candidate, tile)).length >= 2;
}

export function canKong(
  tiles: readonly PlayTile[], tile: PlayTile, kind: KongKind, exposed: readonly Meld[] = [],
): boolean {
  const count = tiles.filter(candidate => sameTile(candidate, tile)).length;
  if (kind === 'concealed') return count === 4;
  if (kind === 'exposed') return count >= 3;
  return count >= 1 && exposed.some(set =>
    set.kind === 'pung' && !set.concealed && sameTile(set.tiles[0], tile));
}

export function chowOptions(tiles: readonly PlayTile[], tile: PlayTile): Meld[] {
  if (tile.kind !== 'suit') return [];
  const index = PLAY_TILES.findIndex(candidate => sameTile(candidate, tile));
  const options: Meld[] = [];
  for (let offset = -2; offset <= 0; offset++) {
    const start = tile.rank + offset;
    if (start < 1 || start > 7) continue;
    const sequence = PLAY_TILES.slice(index + offset, index + offset + 3) as
      [SuitedTile, SuitedTile, SuitedTile];
    if (sequence.filter(candidate => !sameTile(candidate, tile))
      .every(candidate => tiles.some(held => sameTile(held, candidate)))) {
      options.push({ kind: 'chow', tiles: sequence });
    }
  }
  return options;
}
