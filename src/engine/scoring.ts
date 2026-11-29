import { winningDecompositions, type Meld, type WinDecomposition } from './hand';
import { sameTile, type FlowerTile, type PlayTile, type WindTile } from './tiles';

export interface ScoringSettings {
  minFaan: number;
  faanCap: number;
  sevenPairs: boolean;
  flowersOn: boolean;
}

export interface WinContext {
  selfDraw?: boolean;
  robbingKong?: boolean;
  kongReplacement?: boolean;
  doubleKongReplacement?: boolean;
  lastWallTile?: boolean;
  heavenly?: boolean;
  earthly?: boolean;
  claimedTileCompletesPair?: boolean;
}

export interface ScoringInput {
  /** Concealed tiles, including the winning tile. Declared kongs go in melds. */
  concealed: readonly PlayTile[];
  melds: readonly Meld[];
  winningTile: PlayTile;
  seatWind: WindTile['wind'];
  roundWind: WindTile['wind'];
  flowers: readonly FlowerTile[];
  settings: ScoringSettings;
  context: WinContext;
}

export interface FaanItem { name: string; faan: number }
export interface ScoreResult { items: FaanItem[]; total: number; isLimit: boolean }

function result(items: FaanItem[], settings: ScoringSettings, isLimit = false): ScoreResult {
  return {
    items: items.length ? items : [{ name: '雞糊', faan: 0 }],
    total: isLimit ? settings.faanCap : Math.min(settings.faanCap,
      items.reduce((sum, item) => sum + item.faan, 0)),
    isLimit,
  };
}

function scoreDecomposition(input: ScoringInput, decomposition: WinDecomposition): ScoreResult {
  const { concealed, melds, winningTile, seatWind, roundWind, flowers, settings, context } = input;
  const tiles = [...concealed, ...melds.flatMap(set => [...set.tiles])];
  const items: FaanItem[] = [];
  const limits: FaanItem[] = [];
  const add = (name: string, faan: number) => items.push({ name, faan });
  const limit = (name: string) => limits.push({ name, faan: settings.faanCap });
  const terminal = (tile: PlayTile) => tile.kind === 'suit' && (tile.rank === 1 || tile.rank === 9);
  const closed = melds.every(set => set.concealed);
  const suits = new Set(tiles.flatMap(tile => tile.kind === 'suit' ? [tile.suit] : []));
  const honours = tiles.some(tile => tile.kind !== 'suit');

  if (suits.size === 0) limit('字一色');
  else if (suits.size === 1) add(honours ? '混一色' : '清一色', honours ? 3 : 7);
  if (context.heavenly) limit('天糊');
  if (context.earthly) limit('地糊');
  if (decomposition.kind === 'thirteenOrphans') limit('十三么');
  if (decomposition.kind === 'sevenPairs') {
    add('七對子', 4);
  }

  // Nine gates has no declared sets, including concealed kongs.
  if (melds.length === 0 && suits.size === 1 && !honours) {
    const counts = Array<number>(10).fill(0);
    for (const tile of concealed) if (tile.kind === 'suit') counts[tile.rank]++;
    if (counts[1] >= 3 && counts[9] >= 3 && counts.slice(2, 9).every(count => count >= 1)) {
      limit('九子連環');
    }
  }

  let concealedPungs = false;
  if (decomposition.kind === 'standard') {
    const { sets, pair } = decomposition;
    const pungs = sets.filter(set => set.kind !== 'chow');
    const dragons = pungs.filter(set => set.tiles[0].kind === 'dragon');
    const winds = pungs.filter(set => set.tiles[0].kind === 'wind');
    if (sets.every(set => set.kind === 'chow')) add('平糊', 1);
    if (pungs.length === 4) {
      add('對對糊', 3);
      if (tiles.every(terminal)) limit('清么九');
      else if (tiles.every(tile => terminal(tile) || tile.kind !== 'suit')) add('混么九', 1);
      concealedPungs = sets.every(set => set.concealed) &&
        (!!context.selfDraw || (!!context.claimedTileCompletesPair && sameTile(pair[0], winningTile)));
      if (concealedPungs) limit('坎坎糊');
    }
    if (sets.every(set => set.kind === 'kong')) limit('十八羅漢');
    for (const set of dragons) add('番子', 1);
    for (const set of winds) {
      const tile = set.tiles[0];
      if (tile.kind === 'wind' && tile.wind === seatWind) add('門風', 1);
      if (tile.kind === 'wind' && tile.wind === roundWind) add('圈風', 1);
    }
    if (dragons.length === 2 && pair[0].kind === 'dragon') add('小三元', 5);
    if (dragons.length === 3) add('大三元', 8);
    if (winds.length === 3 && pair[0].kind === 'wind') add('小四喜', 6);
    if (winds.length === 4) limit('大四喜');
  }

  if (closed && decomposition.kind === 'standard' && !concealedPungs &&
      !limits.some(item => item.name === '九子連環')) add('門前清', 1);
  if (context.selfDraw) add('自摸', 1);
  if (context.doubleKongReplacement) add('槓上槓', 8);
  else if (context.kongReplacement) add('槓上開花', 1);
  if (context.lastWallTile && context.selfDraw) add('海底撈月', 1);
  if (context.robbingKong) add('搶槓糊', 1);

  if (settings.flowersOn) {
    if (flowers.length === 0) add('無花', 1);
    const seat = ['east', 'south', 'west', 'north'].indexOf(seatWind) + 1;
    for (const group of ['flowers', 'seasons'] as const) {
      const held = flowers.filter(flower => flower.group === group);
      if (new Set(held.map(flower => flower.seat)).size === 4) add('一台花', 2);
      else if (held.some(flower => flower.seat === seat)) add('正花', 1);
    }
  }
  return limits.length ? result(limits, settings, true) : result(items, settings);
}

/** Returns null for a hand that cannot win under the selected settings. */
export function scoreHand(input: ScoringInput): ScoreResult | null {
  const decompositions = winningDecompositions(input.concealed, input.melds, input.settings);
  let best: ScoreResult | null = null;
  for (const decomposition of decompositions) {
    const score = scoreDecomposition(input, decomposition);
    if (!best || score.total > best.total ||
        (score.total === best.total && score.isLimit && !best.isLimit) ||
        (score.total === best.total && score.isLimit === best.isLimit &&
          score.items.reduce((sum, item) => sum + item.faan, 0) >
          best.items.reduce((sum, item) => sum + item.faan, 0))) best = score;
  }
  return best;
}

export function canDeclare(score: ScoreResult | null, settings: ScoringSettings): boolean {
  return score !== null && score.total >= settings.minFaan;
}

export function scoreFlowerWin(count: 7 | 8, settings: ScoringSettings): ScoreResult {
  return count === 7 ? result([{ name: '花糊', faan: 3 }], settings) :
    result([{ name: '八仙過海', faan: settings.faanCap }], settings, true);
}
