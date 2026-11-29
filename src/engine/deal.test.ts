import { expect, it } from 'vitest';
import { deal } from './deal';
import { buildTileSet, tileName } from './tiles';
import { Wall } from './wall';

it('deals deterministic hands, immediately replacing and recording flowers', () => {
  let seed = 42;
  const rng = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const wall = new Wall(buildTileSet(), rng);
  const hands = deal(wall, 3)!;

  expect(hands.map(hand => hand.tiles.length)).toEqual([13, 13, 13, 14]);
  expect(hands.flatMap(hand => hand.tiles).map(tile => tile.kind)).not.toContain('flower');
  expect(hands.map(hand => hand.flowers.map(tileName))).toEqual([['菊'], ['竹', '蘭'], ['夏'], []]);
  expect(wall.remaining).toBe(87);
  expect(wall.remaining + hands.reduce((sum, hand) => sum + hand.tiles.length + hand.flowers.length, 0))
    .toBe(144);

  // Force a normal draw to hit a flower, then another flower at the back.
  const tiles = buildTileSet(false);
  const flowers = buildTileSet().filter(tile => tile.kind === 'flower');
  const chainedWall = new Wall([flowers[0], ...tiles, flowers[1]], () => 0.999999);
  const chainedHands = deal(chainedWall, 3)!;
  expect(chainedHands.map(hand => hand.tiles.length)).toEqual([13, 13, 13, 14]);
  expect(chainedHands.map(hand => hand.flowers.map(tileName))).toEqual([[], [], [], ['梅', '蘭']]);
  expect(chainedWall.remaining).toBe(83);
});
