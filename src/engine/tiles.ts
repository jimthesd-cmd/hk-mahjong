/** Seats in play order: human, right, opposite, left. */
export type Seat = 0 | 1 | 2 | 3;
/** The three numbered suits. */
export type Suit = 'characters' | 'dots' | 'bamboo';
/** Number printed on a suited tile. */
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
/** Numbered tile in one of the three suits. */
export type SuitedTile = { kind: 'suit'; suit: Suit; rank: Rank };
/** Wind tile, in east–south–west–north order. */
export type WindTile = { kind: 'wind'; wind: 'east' | 'south' | 'west' | 'north' };
/** Red, green or white dragon. */
export type DragonTile = { kind: 'dragon'; dragon: 'red' | 'green' | 'white' };
/** Flower or season, numbered 1–4 for east–south–west–north. */
export type FlowerTile = { kind: 'flower'; group: 'flowers' | 'seasons'; seat: 1 | 2 | 3 | 4 };
/** Tile that can form a hand or meld. */
export type PlayTile = SuitedTile | WindTile | DragonTile;
/** Any tile in the wall, including flowers. */
export type Tile = PlayTile | FlowerTile;

export function tileName(tile: Tile): string {
  switch (tile.kind) {
    case 'suit':
      return '一二三四五六七八九'[tile.rank - 1] +
        { characters: '萬', dots: '筒', bamboo: '索' }[tile.suit];
    case 'wind': return { east: '東', south: '南', west: '西', north: '北' }[tile.wind];
    case 'dragon': return { red: '中', green: '發', white: '白' }[tile.dragon];
    case 'flower': return (tile.group === 'flowers' ? '梅蘭菊竹' : '春夏秋冬')[tile.seat - 1];
  }
}

export function buildTileSet(flowers = true): Tile[] {
  const tiles: Tile[] = [];
  for (const tile of PLAY_TILES) {
    for (let copy = 0; copy < 4; copy++) tiles.push({ ...tile });
  }
  if (flowers) {
    for (const group of ['flowers', 'seasons'] as const) {
      for (const seat of [1, 2, 3, 4] as const) tiles.push({ kind: 'flower', group, seat });
    }
  }
  return tiles;
}

/** One of each playable tile, ordered by suit then honours. */
export const PLAY_TILES: readonly PlayTile[] = [
  ...(['characters', 'dots', 'bamboo'] as const).flatMap(suit =>
    ([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map(rank => ({ kind: 'suit' as const, suit, rank }))),
  ...(['east', 'south', 'west', 'north'] as const).map(wind => ({ kind: 'wind' as const, wind })),
  ...(['red', 'green', 'white'] as const).map(dragon => ({ kind: 'dragon' as const, dragon })),
];

export function sameTile(a: PlayTile, b: PlayTile): boolean {
  return tileName(a) === tileName(b);
}
