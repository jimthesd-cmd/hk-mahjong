import { describe, expect, it } from 'vitest';
import type { Meld } from './hand';
import {
  canDeclare, scoreFlowerWin, scoreHand,
  type ScoreResult, type ScoringInput, type ScoringSettings,
} from './scoring';
import { PLAY_TILES, sameTile, type FlowerTile, type PlayTile, type SuitedTile } from './tiles';

const settings: ScoringSettings = { minFaan: 3, faanCap: 10, sevenPairs: false, flowersOn: false };
const mixed = ['123m', '456m', '789p', '333s'];
const suitNames: Record<string, string> = { m: 'characters', p: 'dots', s: 'bamboo' };
const windNames: Record<string, string> = { E: 'east', S: 'south', W: 'west', N: 'north' };
const dragonNames: Record<string, string> = { R: 'red', G: 'green', B: 'white' };

// m = 萬, p = 筒, s = 索; E/S/W/N winds, R/G/B dragons.
function tiles(notation: string): PlayTile[] {
  return notation.split(' ').flatMap(token => {
    const suited = token.match(/^([1-9]+)([mps])$/);
    if (suited) return [...suited[1]].map(rank => PLAY_TILES.find(tile =>
      tile.kind === 'suit' && tile.rank === Number(rank) &&
      tile.suit === suitNames[suited[2]])!);
    return [...token].map(letter => PLAY_TILES.find(tile => tile.kind === 'wind'
      ? tile.wind === windNames[letter]
      : tile.kind === 'dragon' && tile.dragon === dragonNames[letter])!);
  });
}

function meld(notation: string): Meld {
  const held = tiles(notation);
  if (held.length === 4) return { kind: 'kong', tiles: held as [PlayTile, PlayTile, PlayTile, PlayTile] };
  if (sameTile(held[0], held[1])) return { kind: 'pung', tiles: held as [PlayTile, PlayTile, PlayTile] };
  return { kind: 'chow', tiles: held as [SuitedTile, SuitedTile, SuitedTile] };
}

function raw(notation: string, options: Partial<ScoringInput> = {}): ScoreResult | null {
  const concealed = tiles(notation);
  return scoreHand({
    concealed, melds: [], winningTile: concealed[concealed.length - 1],
    seatWind: 'south', roundWind: 'west', flowers: [], settings, context: {}, ...options,
  });
}

function standard(
  sets = mixed, pair = 'BB', options: Partial<ScoringInput> = {}, exposed = 1,
): ScoreResult | null {
  return raw([...sets.slice(exposed), pair].join(' '), {
    melds: sets.slice(0, exposed).map(meld), ...options,
  });
}

function check(score: ScoreResult | null, total: number, entries: [string, number][], isLimit = false): void {
  expect(score).not.toBeNull();
  expect(score!.total).toBe(total);
  expect(score!.isLimit).toBe(isLimit);
  expect(score!.items.map(item => `${item.name}:${item.faan}`).sort())
    .toEqual(entries.map(([name, faan]) => `${name}:${faan}`).sort());
}

function flower(group: FlowerTile['group'], seat: FlowerTile['seat']): FlowerTile {
  return { kind: 'flower', group, seat };
}
const flowerGroup = (group: FlowerTile['group']) => ([1, 2, 3, 4] as const).map(seat => flower(group, seat));

describe('hand patterns', () => {
  it('shows 雞糊 only at zero total', () => {
    check(standard(), 0, [['雞糊', 0]]);
  });

  it('scores 平糊 and 對對糊', () => {
    check(standard(['123m', '456m', '789p', '456s']), 1, [['平糊', 1]]);
    check(standard(['222m', '444p', '666s', '888s']), 3, [['對對糊', 3]]);
  });

  it('scores 混一色, 清一色 and limit 字一色', () => {
    check(standard(['123m', '456m', '789m', 'EEE']), 3, [['混一色', 3]]);
    check(standard(['123m', '456m', '789m', '222m'], '55m'), 7, [['清一色', 7]]);
    check(standard(['EEE', 'SSS', 'WWW', 'RRR']), 10, [['字一色', 10]], true);
  });

  it('stacks 混么九 with 對對糊 and scores 清么九 as limit', () => {
    check(standard(['111m', '999p', 'EEE', 'RRR']), 5,
      [['對對糊', 3], ['混么九', 1], ['番子', 1]]);
    check(standard(['111m', '999m', '111p', '999s'], '99p'), 10, [['清么九', 10]], true);
  });

  it('scores 番子 per dragon pung or kong', () => {
    check(standard(['123m', '456p', '789s', 'RRR']), 1, [['番子', 1]]);
    check(standard(['RRRR', '456m', '789p', '333s']), 1, [['番子', 1]]);
  });

  it('scores 門風 and 圈風 separately and together', () => {
    const sets = ['123m', '456p', '789s', 'EEE'];
    check(standard(sets, 'BB', { seatWind: 'east', roundWind: 'south' }), 1, [['門風', 1]]);
    check(standard(sets, 'BB', { seatWind: 'south', roundWind: 'east' }), 1, [['圈風', 1]]);
    check(standard(sets, 'BB', { seatWind: 'east', roundWind: 'east' }), 2,
      [['門風', 1], ['圈風', 1]]);
    check(standard(['EEEE', '456m', '789p', '333s'], 'BB', { seatWind: 'east', roundWind: 'east' }),
      2, [['門風', 1], ['圈風', 1]]);
  });

  it('adds 小三元 and 大三元 to their dragon items', () => {
    check(standard(['123m', '456p', 'RRR', 'GGG']), 7,
      [['小三元', 5], ['番子', 1], ['番子', 1]]);
    check(standard(['123m', 'RRR', 'GGG', 'BBB'], '55p', {
      settings: { ...settings, faanCap: 13 },
    }), 11, [['大三元', 8], ['番子', 1], ['番子', 1], ['番子', 1]]);
  });

  it('scores 小四喜 and limit 大四喜', () => {
    check(standard(['EEE', 'SSS', 'WWW', '123m'], 'NN', { seatWind: 'north', roundWind: 'north' }),
      9, [['混一色', 3], ['小四喜', 6]]);
    check(standard(['EEE', 'SSS', 'WWW', 'NNN'], '55m'), 10, [['大四喜', 10]], true);
  });

  it('scores 十三么 without normal items', () => {
    check(raw('19m 19p 19s ESWNRGBB', {
      context: { selfDraw: true }, settings: { ...settings, flowersOn: true },
    }), 10, [['十三么', 10]], true);
  });

  it('scores 九子連環 only with no declared sets', () => {
    check(raw('1112345678999m 5m', { context: { selfDraw: true } }),
      10, [['九子連環', 10]], true);
    check(standard(['234m', '111m', '678m', '999m'], '55m'), 7, [['清一色', 7]]);
  });

  it('scores 坎坎糊 on self-draw or an explicitly claimed pair', () => {
    const sets = ['222m', '444p', '666s', '888s'];
    check(standard(sets, 'BB', { context: { selfDraw: true } }, 0),
      10, [['坎坎糊', 10]], true);
    check(standard(sets, 'BB', { context: { claimedTileCompletesPair: true } }, 0),
      10, [['坎坎糊', 10]], true);
    // The tile matching the pair is insufficient without the caller's completion flag.
    check(standard(sets, 'BB', { context: { claimedTileCompletesPair: false } }, 0),
      4, [['對對糊', 3], ['門前清', 1]]);
    check(standard(sets, 'BB', {
      winningTile: tiles('2m')[0], context: { claimedTileCompletesPair: false },
    }, 0), 4, [['對對糊', 3], ['門前清', 1]]);
    check(standard(sets, 'BB', {
      winningTile: tiles('2m')[0], context: { claimedTileCompletesPair: true },
    }, 0), 4, [['對對糊', 3], ['門前清', 1]]);
    check(standard(sets, 'BB', { context: { selfDraw: true } }),
      4, [['對對糊', 3], ['自摸', 1]]);
  });

  it('scores 十八羅漢 and retains only limit items when limits overlap', () => {
    const sets = ['2222m', '4444p', '6666s', '8888s'];
    check(standard(sets, 'BB', {}, 4), 10, [['十八羅漢', 10]], true);
    check(standard(sets, 'BB', {
      melds: sets.map(set => ({ ...meld(set), concealed: true })), context: { selfDraw: true },
    }, 4), 10, [['坎坎糊', 10], ['十八羅漢', 10]], true);
  });

  it('takes the highest scoring interpretation of 111222333', () => {
    check(standard(['777p', '111m', '222m', '333m'], 'BB'), 3, [['對對糊', 3]]);
  });

  it('prefers a limit interpretation even when a normal interpretation also reaches the cap', () => {
    check(raw('11122233344455m', {
      context: { selfDraw: true }, settings: { ...settings, flowersOn: true },
    }), 10, [['坎坎糊', 10]], true);
  });
});

describe('winning context', () => {
  it('scores 自摸 and 門前清, stacking to two', () => {
    check(standard(mixed, 'BB', { context: { selfDraw: true } }), 1, [['自摸', 1]]);
    check(standard(mixed, 'BB', {}, 0), 1, [['門前清', 1]]);
    check(standard(mixed, 'BB', { context: { selfDraw: true } }, 0),
      2, [['門前清', 1], ['自摸', 1]]);
  });

  it('allows 門前清 with a concealed kong but not an exposed kong', () => {
    const kong = meld('1111m');
    const sets = ['1111m', '456m', '789p', '333s'];
    check(standard(sets, 'BB', { melds: [{ ...kong, concealed: true }] }), 1, [['門前清', 1]]);
    check(standard(sets), 0, [['雞糊', 0]]);
  });

  it('scores 天糊 and 地糊 as limits', () => {
    check(standard(mixed, 'BB', { context: { heavenly: true, selfDraw: true } }, 0),
      10, [['天糊', 10]], true);
    check(standard(mixed, 'BB', { context: { earthly: true } }, 0), 10, [['地糊', 10]], true);
  });

  it('scores 槓上開花 and replaces it with 槓上槓', () => {
    const sets = ['1111m', '456m', '789p', '333s'];
    check(standard(sets, 'BB', { context: { selfDraw: true, kongReplacement: true } }),
      2, [['自摸', 1], ['槓上開花', 1]]);
    check(standard(sets, 'BB', {
      context: { selfDraw: true, kongReplacement: true, doubleKongReplacement: true },
    }), 9, [['自摸', 1], ['槓上槓', 8]]);
  });

  it('scores 海底撈月 only on self-draw and scores 搶槓糊', () => {
    check(standard(mixed, 'BB', { context: { selfDraw: true, lastWallTile: true } }),
      2, [['自摸', 1], ['海底撈月', 1]]);
    check(standard(mixed, 'BB', { context: { lastWallTile: true } }), 0, [['雞糊', 0]]);
    check(standard(mixed, 'BB', { context: { robbingKong: true } }), 1, [['搶槓糊', 1]]);
  });
});

describe('flowers', () => {
  const withFlowers = { ...settings, flowersOn: true };

  it('scores 無花 only when flowers are enabled and none are held', () => {
    check(standard(mixed, 'BB', { settings: withFlowers }), 1, [['無花', 1]]);
    check(standard(mixed, 'BB', { settings: withFlowers, flowers: [flower('flowers', 1)] }),
      0, [['雞糊', 0]]);
    check(standard(), 0, [['雞糊', 0]]);
  });

  it.each(['east', 'south', 'west', 'north'] as const)('maps %s 正花 to its seat, at most twice', wind => {
    const seat = (['east', 'south', 'west', 'north'].indexOf(wind) + 1) as FlowerTile['seat'];
    check(standard(mixed, 'BB', {
      settings: withFlowers, seatWind: wind, flowers: [flower('flowers', seat)],
    }), 1, [['正花', 1]]);
    check(standard(mixed, 'BB', {
      settings: withFlowers, seatWind: wind,
      flowers: [flower('flowers', seat), flower('seasons', seat)],
    }), 2, [['正花', 1], ['正花', 1]]);
  });

  it.each(['flowers', 'seasons'] as const)('replaces 正花 with 一台花 for a full %s group', group => {
    check(standard(mixed, 'BB', { settings: withFlowers, flowers: flowerGroup(group) }),
      2, [['一台花', 2]]);
    const other = group === 'flowers' ? 'seasons' : 'flowers';
    check(standard(mixed, 'BB', {
      settings: withFlowers, flowers: [...flowerGroup(group), flower(other, 2)],
    }), 3, [['一台花', 2], ['正花', 1]]);
  });

  it('scores both full groups separately and ignores flowers when disabled', () => {
    const flowers = [...flowerGroup('flowers'), ...flowerGroup('seasons')];
    check(standard(mixed, 'BB', { settings: withFlowers, flowers }), 4,
      [['一台花', 2], ['一台花', 2]]);
    check(standard(mixed, 'BB', { flowers }), 0, [['雞糊', 0]]);
  });

  it('scores 花糊 alone and 八仙過海 as a limit', () => {
    check(scoreFlowerWin(7, withFlowers), 3, [['花糊', 3]]);
    check(scoreFlowerWin(8, withFlowers), 10, [['八仙過海', 10]], true);
    check(scoreFlowerWin(8, { ...withFlowers, faanCap: 13 }), 13, [['八仙過海', 13]], true);
  });
});

describe('settings and declaration', () => {
  const pairs = '11m 99m 11p 99p EE RR BB';
  const withPairs = { ...settings, sevenPairs: true };

  it('enables 七對子 only with the setting, using only pair and suit items', () => {
    expect(raw(pairs)).toBeNull();
    check(raw(pairs, { settings: withPairs }), 4, [['七對子', 4]]);
    check(raw(pairs, {
      settings: { ...withPairs, flowersOn: true }, context: { selfDraw: true },
    }), 6, [['七對子', 4], ['自摸', 1], ['無花', 1]]);
    check(raw(pairs, { settings: withPairs, context: { heavenly: true } }),
      10, [['天糊', 10]], true);
    check(raw(pairs, { settings: withPairs, context: { earthly: true } }),
      10, [['地糊', 10]], true);
  });

  it('stacks 七對子 with 混一色, 清一色 or 字一色', () => {
    check(raw('11m 22m 44m 77m EE RR BB', { settings: withPairs }),
      7, [['七對子', 4], ['混一色', 3]]);
    check(raw('11224455778899m', { settings: { ...withPairs, faanCap: 13 } }),
      11, [['七對子', 4], ['清一色', 7]]);
    check(raw('EESSWWNNRRGGBB', { settings: withPairs }), 10, [['字一色', 10]], true);
  });

  it('caps a twelve-faan normal hand at ten, preserving item values', () => {
    check(standard(['123m', 'RRR', 'GGG', 'BBB'], '55p', { context: { selfDraw: true } }),
      10, [['大三元', 8], ['番子', 1], ['番子', 1], ['番子', 1], ['自摸', 1]]);
  });

  it.each([8, 10, 13])('scores a limit at the configured cap %i', faanCap => {
    check(raw('19m 19p 19s ESWNRGBB', { settings: { ...settings, faanCap } }),
      faanCap, [['十三么', faanCap]], true);
  });

  it('rejects two faan at minimum three, accepts three, and rejects invalid hands even at zero minimum', () => {
    expect(canDeclare(standard(mixed, 'BB', { context: { selfDraw: true } }, 0), settings)).toBe(false);
    expect(canDeclare(standard(['222m', '444p', '666s', '888s']), settings)).toBe(true);
    expect(canDeclare(raw('123m 456m'), { ...settings, minFaan: 0 })).toBe(false);
    expect(canDeclare(raw(pairs), settings)).toBe(false);
    expect(canDeclare(standard(), { ...settings, minFaan: 0 })).toBe(true);
  });
});
