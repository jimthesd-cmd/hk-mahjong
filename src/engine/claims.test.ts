import { expect, it } from 'vitest';
import { resolveClaim, robKongWinners, type Claim } from './claims';
import { PLAY_TILES, tileName, type PlayTile } from './tiles';

function hand(names: string): PlayTile[] {
  return names.split(' ').map(name => PLAY_TILES.find(tile => tileName(tile) === name)!);
}

const discard = hand('一萬')[0];

it('prioritises 食糊 over 碰/槓 over 上', () => {
  const claims: Claim[] = [
    { seat: 1, type: 'chow' }, { seat: 2, type: 'pung' }, { seat: 3, type: 'win' },
  ];
  expect(resolveClaim(discard, 0, claims)).toEqual({ seat: 3, type: 'win', tile: discard });
  expect(resolveClaim(discard, 0, claims.slice(0, 2))).toMatchObject({ seat: 2, type: 'pung' });
  expect(resolveClaim(discard, 0, [claims[0], { seat: 2, type: 'kong' }]))
    .toMatchObject({ seat: 2, type: 'kong' });
  expect(resolveClaim(discard, 0, [claims[0]])).toMatchObject({ seat: 1, type: 'chow' });
});

it('rejects chow from a non-adjacent seat and allows the next seat across seat 3', () => {
  expect(resolveClaim(discard, 0, [{ seat: 2, type: 'chow' }])).toBeUndefined();
  expect(resolveClaim(discard, 0, [{ seat: 3, type: 'chow' }])).toBeUndefined();
  expect(resolveClaim(discard, 3, [{ seat: 0, type: 'chow' }])).toMatchObject({ seat: 0, type: 'chow' });
});

it('chooses the nearest of two 食糊 claims in play order', () => {
  expect(resolveClaim(discard, 2, [{ seat: 1, type: 'win' }, { seat: 3, type: 'win' }]))
    .toMatchObject({ seat: 3, type: 'win' });
  expect(resolveClaim(discard, 3, [{ seat: 2, type: 'win' }, { seat: 0, type: 'win' }]))
    .toMatchObject({ seat: 0, type: 'win' });
});

it('finds the seats that can rob an added kong, excluding the declarer', () => {
  const waiting = hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 九筒 東 東 東 白');
  const notWaiting = hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 九筒 東 東 東 發');
  expect(robKongWinners(hand('白')[0], 2, [
    { seat: 1, tiles: waiting }, { seat: 2, tiles: waiting },
    { seat: 3, tiles: waiting }, { seat: 0, tiles: notWaiting },
  ])).toEqual([3, 1]);
});
