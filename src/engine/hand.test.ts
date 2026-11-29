import { describe, expect, it } from 'vitest';
import { winningDecompositions, waits, type Meld } from './hand';
import { PLAY_TILES, tileName, type PlayTile, type Rank } from './tiles';

function hand(names: string): PlayTile[] {
  return names.split(' ').map(name => PLAY_TILES.find(tile => tileName(tile) === name)!);
}

describe('winning hands', () => {
  it('recognises standard wins and rejects incomplete or invalid hands', () => {
    const winning = hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 九筒 東 東 東 白 白');
    expect(winningDecompositions(winning)).toHaveLength(1);
    expect(winningDecompositions(winning.slice(0, -1))).toEqual([]);
    expect(winningDecompositions([...winning.slice(0, -1), ...hand('發')])).toEqual([]);

    const ambiguous = hand('一萬 一萬 一萬 二萬 二萬 二萬 三萬 三萬 三萬 四萬 四萬 四萬 五萬 五萬');
    const decompositions = winningDecompositions(ambiguous);
    const keys = decompositions.map(result => result.kind === 'standard'
      ? `${tileName(result.pair[0])}:${result.sets.map(set => `${set.kind}:${set.tiles.map(tileName).join('')}`).join('|')}`
      : result.kind);
    expect(decompositions).toHaveLength(4);
    expect(new Set(keys).size).toBe(4);
    expect(decompositions.some(result => result.kind === 'standard' &&
      result.sets.every(set => set.kind === 'pung'))).toBe(true);
    expect(decompositions.some(result => result.kind === 'standard' &&
      result.sets.some(set => set.kind === 'chow'))).toBe(true);
  });

  it('recognises hands with exposed sets, including a kong', () => {
    const east = hand('東')[0];
    const white = hand('白')[0];
    const exposed: Meld[] = [
      { kind: 'pung', tiles: [east, east, east] },
      { kind: 'kong', tiles: [white, white, white, white] },
    ];
    const result = winningDecompositions(hand('一萬 二萬 三萬 四萬 五萬 六萬 發 發'), exposed);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ kind: 'standard', sets: [exposed[0], exposed[1],
      { kind: 'chow' }, { kind: 'chow' }] });
    expect(winningDecompositions(hand('一萬 二萬 三萬 四萬 五萬 六萬 發 中'), exposed)).toEqual([]);
  });

  it('recognises 十三么', () => {
    const orphans = hand('一萬 九萬 一筒 九筒 一索 九索 東 南 西 北 中 發 白 白');
    expect(winningDecompositions(orphans)).toMatchObject([{ kind: 'thirteenOrphans' }]);
    expect(winningDecompositions([...orphans.slice(0, 12), ...hand('發 發')])).toEqual([]);
  });

  it('accepts 七對子 only when enabled', () => {
    const pairs = hand('一萬 一萬 九萬 九萬 一筒 一筒 九筒 九筒 東 東 中 中 白 白');
    expect(winningDecompositions(pairs)).toEqual([]);
    expect(winningDecompositions(pairs, [], { sevenPairs: true })).toMatchObject([{ kind: 'sevenPairs' }]);
  });

  it('recognises 九子連環 with each of its nine waits', () => {
    const nineGates = hand('一萬 一萬 一萬 二萬 三萬 四萬 五萬 六萬 七萬 八萬 九萬 九萬 九萬');
    expect(waits(nineGates).map(tileName)).toEqual([
      '一萬', '二萬', '三萬', '四萬', '五萬', '六萬', '七萬', '八萬', '九萬',
    ]);
    for (let rank = 1; rank <= 9; rank++) {
      expect(winningDecompositions([...nineGates, { kind: 'suit', suit: 'characters', rank: rank as Rank }])
        .some(result => result.kind === 'standard')).toBe(true);
    }
  });

  it('lists the tiles that complete a simple tenpai hand', () => {
    const tiles = hand('一萬 二萬 三萬 四萬 五萬 六萬 七筒 八筒 九筒 東 東 東 白');
    expect(waits(tiles).map(tileName)).toEqual(['白']);
  });
});
