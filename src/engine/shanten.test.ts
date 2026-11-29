import { expect, it } from 'vitest';
import { shanten } from './shanten';
import { PLAY_TILES, tileName, type PlayTile } from './tiles';

const hand = (names: string): PlayTile[] => names.split(' ').map(name =>
  PLAY_TILES.find(tile => tileName(tile) === name)!);

it('returns -1 for a complete standard hand and 0 for ready', () => {
  const complete = hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 九筒 東 東 東 白 白');
  expect(shanten(complete)).toBe(-1);
  expect(shanten(complete.slice(0, -1))).toBe(0);
  expect(shanten(hand('一萬 二萬 三萬 白 白'), 3)).toBe(-1);
  expect(shanten(hand('一萬 二萬 白 白'), 3)).toBe(0);
});

it('counts known one- and two-shanten shapes, including overlapping runs', () => {
  expect(shanten(hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 九筒 東 東 白 發'))).toBe(1);
  expect(shanten(hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 東 東 白 發 中'))).toBe(2);
  expect(shanten(hand('一萬 二萬 三萬 三萬 四萬 五萬 六萬 七萬 九筒 東 東 白 發'))).toBe(2);
  expect(shanten(hand('一萬 二萬 三萬 四筒 五筒 東 東'), 2)).toBe(0);
  expect(shanten(hand('一萬 二萬 三萬 四筒 六筒 東 白'), 2)).toBe(1);
});

it('includes 十三么 only without declared melds', () => {
  const ready = hand('一萬 九萬 一筒 九筒 一索 九索 東 南 西 北 中 發 白');
  expect(shanten(ready)).toBe(0);
  expect(shanten([...ready, ...hand('白')])).toBe(-1);
  expect(shanten(hand('一萬 九萬 一筒 九筒 一索 九索 東 南 西 北 中 發 發'))).toBe(0);
  expect(shanten(hand('一萬 九萬 一筒 九筒 一索 九索 東 南 西 北 中 二萬 三筒'))).toBe(2);
  expect(shanten(ready.slice(0, 10), 1)).toBeGreaterThan(0);
});

it('includes 七對子 only when enabled and treats a quad as one distinct pair', () => {
  const complete = hand('一萬 一萬 九萬 九萬 一筒 一筒 九筒 九筒 東 東 中 中 白 白');
  expect(shanten(complete)).toBeGreaterThan(-1);
  expect(shanten(complete, 0, { sevenPairs: true })).toBe(-1);
  expect(shanten(complete.slice(0, -1), 0, { sevenPairs: true })).toBe(0);
  expect(shanten(hand('一萬 一萬 九萬 九萬 一筒 一筒 九筒 九筒 東 東 中 發 白'),
    0, { sevenPairs: true })).toBe(1);
  expect(shanten(hand('一萬 一萬 一萬 一萬 九筒 九筒 東 東 中 中 白 白 發 發'),
    0, { sevenPairs: true })).toBe(1);
  expect(shanten(complete.slice(0, 10), 1, { sevenPairs: true })).toBeGreaterThan(0);
});
