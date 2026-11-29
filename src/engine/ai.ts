import type { Action, GameState, Player } from './game';
import type { Meld } from './hand';
import { canDeclare, scoreHand } from './scoring';
import { shanten, standardShanten, tileIndex } from './shanten';
import { PLAY_TILES, sameTile, type PlayTile, type Seat, type Suit } from './tiles';

type Difficulty = '容易' | '普通' | '困難';
const pick = <T>(items: readonly T[], rng: () => number): T => items[Math.floor(rng() * items.length)];

export function chooseTurnAction(state: GameState, seat: Seat, rng: () => number = Math.random,
  difficulty: Difficulty = '容易'): Action {
  if (difficulty !== '容易') return plannedTurn(state, seat, rng, difficulty === '困難');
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
  if (difficulty !== '容易') return plannedClaim(state, seat, difficulty === '困難');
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

type Plan =
  | { kind: 'plain' }
  | { kind: 'pungs' }
  | { kind: 'flush'; suit: Suit; pure: boolean }
  | { kind: 'value'; values: number[] };

function valueFaan(state: GameState, seat: Seat, tile: PlayTile): number {
  return tile.kind === 'dragon' ? 1 : tile.kind === 'wind'
    ? Number(tile.wind === state.players[seat].wind) + Number(tile.wind === state.roundWind) : 0;
}

function flowerFaan(state: GameState, seat: Seat): number {
  if (!state.settings.flowersOn) return 0;
  const player = state.players[seat];
  if (!player.flowers.length) return 1;
  const wind = ['east', 'south', 'west', 'north'].indexOf(player.wind) + 1;
  return (['flowers', 'seasons'] as const).reduce((sum, group) => {
    const held = player.flowers.filter(tile => tile.group === group);
    return sum + (held.length === 4 ? 2 : Number(held.some(tile => tile.seat === wind)));
  }, 0);
}

/** Project the target's faan including a possible self-draw, without inventing future flowers. */
function targetFaan(state: GameState, seat: Seat, plan: Plan, melds: readonly Meld[]): number {
  let faan = flowerFaan(state, seat) + 1 + Number(melds.every(set => set.concealed));
  const values = new Set(melds.filter(set => set.kind !== 'chow').map(set => tileIndex(set.tiles[0])));
  if (plan.kind === 'value') for (const index of plan.values) values.add(index);
  for (const index of values) faan += valueFaan(state, seat, PLAY_TILES[index]);
  if (plan.kind === 'flush') faan += plan.pure ? 7 : 3;
  if (plan.kind === 'pungs') faan += 3;
  if (plan.kind === 'value' && [31, 32, 33].every(index => values.has(index))) faan += 8;
  return Math.min(faan, state.settings.faanCap);
}

function distance(tiles: readonly PlayTile[], melds: readonly Meld[], plan: Plan, sevenPairs: boolean): number {
  if (plan.kind === 'plain') return shanten(tiles, melds.length, { sevenPairs });
  if (plan.kind === 'pungs') return standardShanten(tiles, melds.length, true);
  if (plan.kind === 'flush') {
    return shanten(tiles.filter(tile => tile.kind === 'suit' ? tile.suit === plan.suit : !plan.pure),
      melds.length, { sevenPairs });
  }
  const required = plan.values.filter(index => !melds.some(set =>
    set.kind !== 'chow' && tileIndex(set.tiles[0]) === index));
  let missing = 0;
  const rest = [...tiles];
  for (const index of required) {
    let count = 0;
    for (let i = rest.length - 1; i >= 0 && count < 3; i--) {
      if (tileIndex(rest[i]) === index) { rest.splice(i, 1); count++; }
    }
    missing += 3 - count;
  }
  return standardShanten(rest, melds.length + required.length) + missing;
}

function choosePlan(state: GameState, seat: Seat, hard: boolean): Plan {
  const { tiles, melds } = state.players[seat];
  const counts = Array<number>(34).fill(0);
  for (const tile of tiles) counts[tileIndex(tile)]++;
  const plans: Plan[] = [{ kind: 'plain' }];
  const suits: Suit[] = ['characters', 'dots', 'bamboo'];
  for (const suit of suits) {
    const compatible = melds.every(set => set.tiles.every(tile => tile.kind !== 'suit' || tile.suit === suit));
    const held = tiles.filter(tile => tile.kind === 'suit' && tile.suit === suit).length;
    if (compatible && (held >= 7 || melds.some(set => set.tiles[0].kind === 'suit'))) {
      plans.push({ kind: 'flush', suit, pure: false });
      if ((hard || tiles.every(tile => tile.kind === 'suit')) &&
          melds.every(set => set.tiles.every(tile => tile.kind === 'suit'))) {
        plans.push({ kind: 'flush', suit, pure: true });
      }
    }
  }
  if (melds.every(set => set.kind !== 'chow') &&
      counts.filter(count => count >= 2).length + melds.length >= 4) plans.push({ kind: 'pungs' });
  const values = counts.flatMap((count, index) => count >= 2 && valueFaan(state, seat, PLAY_TILES[index])
    ? [index] : []);
  if (values.length) plans.push({ kind: 'value', values });
  if (hard && counts.slice(31).filter(count => count >= 2).length +
      melds.filter(set => set.tiles[0].kind === 'dragon').length >= 2 &&
      melds.filter(set => set.tiles[0].kind !== 'dragon').length <= 1) {
    const dragons = [...new Set([...values, 31, 32, 33])];
    if (dragons.filter(index => !melds.some(set => tileIndex(set.tiles[0]) === index)).length + melds.length <= 4) {
      plans.push({ kind: 'value', values: dragons });
    }
  }
  const viable = plans.filter(plan => targetFaan(state, seat, plan, melds) >= state.settings.minFaan);
  // A closed all-chow hand can earn one further faan even without value honours.
  if (!viable.length && melds.every(set => set.kind === 'chow') &&
      targetFaan(state, seat, { kind: 'plain' }, melds) + 1 >= state.settings.minFaan) return { kind: 'plain' };
  const candidates = viable.length ? viable : plans;
  let best = candidates[0];
  let bestCost = Infinity;
  for (const plan of candidates) {
    const faan = targetFaan(state, seat, plan, melds);
    const cost = distance(tiles, melds, plan, state.settings.sevenPairs) -
      (plan.kind === 'plain' ? 0 : 0.5) - (hard ? Math.min(8, faan) * 0.18 : 0);
    if (cost < bestCost) { best = plan; bestCost = cost; }
  }
  return best;
}

function visibleCounts(state: GameState, seat: Seat): number[] {
  const counts = Array<number>(34).fill(0);
  for (const player of state.players) {
    for (const tile of [...player.discards, ...player.melds.flatMap(set => [...set.tiles])]) counts[tileIndex(tile)]++;
  }
  for (const tile of state.players[seat].tiles) counts[tileIndex(tile)]++;
  return counts;
}

function threat(player: Player): boolean {
  const exposed = player.melds.filter(set => !set.concealed);
  const suited = exposed.flatMap(set => set.tiles.filter(tile => tile.kind === 'suit'));
  return exposed.length >= 3 || (exposed.length >= 2 && suited.length > 0 &&
    new Set(suited.map(tile => tile.kind === 'suit' && tile.suit)).size === 1);
}

function danger(state: GameState, seat: Seat, tile: PlayTile, visible: number[]): number {
  let total = 0;
  for (let other = 0; other < 4; other++) {
    if (other === seat) continue;
    const player = state.players[other];
    if (player.discards.some(discard => sameTile(discard, tile))) continue;
    const exposed = player.melds.filter(set => !set.concealed);
    const suits = exposed.flatMap(set => set.tiles.flatMap(t => t.kind === 'suit' ? [t.suit] : []));
    let risk = threat(player) ? 4 : 1;
    if (suits.length && new Set(suits).size === 1) {
      risk *= tile.kind !== 'suit' || tile.suit === suits[0] ? 2 : 0.5;
    }
    if (exposed.filter(set => set.tiles[0].kind !== 'suit').length >= 3 && tile.kind !== 'suit') risk *= 3;
    const seen = visible[tileIndex(tile)];
    risk *= seen >= 4 ? 0.1 : seen === 3 ? 0.35 : seen === 2 ? 0.75 : 1;
    total += risk;
  }
  return total;
}

function without(tiles: readonly PlayTile[], removed: readonly PlayTile[]): PlayTile[] {
  const result = [...tiles];
  for (const tile of removed) result.splice(result.findIndex(held => sameTile(held, tile)), 1);
  return result;
}

function plannedTurn(state: GameState, seat: Seat, rng: () => number, hard: boolean): Action {
  const pending = state.pending;
  if ((pending.kind !== 'turn' && pending.kind !== 'flower') || pending.seat !== seat) {
    throw new Error('No turn for this seat');
  }
  if (pending.kind === 'flower' || pending.canSelfDraw) return { type: 'win' };
  const player = state.players[seat];
  const plan = choosePlan(state, seat, hard);
  const current = distance(player.tiles, player.melds, plan, state.settings.sevenPairs);
  const visible = visibleCounts(state, seat);
  const fold = hard && current >= 2 && state.players.some((other, index) => index !== seat && threat(other));
  if (!fold) {
    for (const tile of pending.concealedKongs) {
      if (plan.kind === 'flush' && (tile.kind === 'suit' ? tile.suit !== plan.suit : plan.pure)) continue;
      const kong: Meld = { kind: 'kong', tiles: [tile, tile, tile, tile], concealed: true };
      if (distance(without(player.tiles, kong.tiles), [...player.melds, kong], plan,
        state.settings.sevenPairs) <= current) return { type: 'concealedKong', tile };
    }
    for (const tile of pending.addedKongs) {
      if (distance(without(player.tiles, [tile]), player.melds, plan,
        state.settings.sevenPairs) <= current) return { type: 'addedKong', tile };
    }
  }
  const unique = [...new Map(player.tiles.map(tile => [tileIndex(tile), tile])).values()];
  const choices = unique.map(tile => {
    const rest = without(player.tiles, [tile]);
    return { tile, rest, distance: distance(rest, player.melds, plan, state.settings.sevenPairs),
      danger: hard ? danger(state, seat, tile, visible) : 0 };
  });
  const safest = Math.min(...choices.map(choice => choice.danger));
  const eligible = fold ? choices.filter(choice => choice.danger === safest) : choices;
  const closest = Math.min(...eligible.map(choice => choice.distance));
  let bestUsefulness = -Infinity;
  let best: typeof choices = [];
  for (const choice of eligible.filter(choice => choice.distance === closest)) {
    let useful = 0;
    const counts = Array<number>(34).fill(0);
    for (const tile of choice.rest) counts[tileIndex(tile)]++;
    const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
    const orphanDistance = 13 - orphans.filter(index => counts[index]).length -
      Number(orphans.some(index => counts[index] >= 2));
    const special = player.melds.length === 0 && (orphanDistance <= closest ||
      (state.settings.sevenPairs && counts.filter(count => count > 0).length < 7));
    for (let index = 0; index < PLAY_TILES.length; index++) {
      const remaining = 4 - visible[index];
      if (remaining <= 0) continue;
      const draw = PLAY_TILES[index];
      if (plan.kind === 'flush' && (draw.kind === 'suit' ? draw.suit !== plan.suit : plan.pure)) continue;
      // An unrelated singleton cannot improve a standard shape. Special hands can
      // still need a previously absent terminal/honour or a new distinct pair type.
      if (!special && !counts[index] && !(plan.kind === 'value' && plan.values.includes(index))) {
        if (draw.kind !== 'suit' || plan.kind === 'pungs' ||
            ![-2, -1, 1, 2].some(offset => draw.rank + offset >= 1 && draw.rank + offset <= 9 && counts[index + offset])) continue;
      }
      const after = [...choice.rest, draw];
      if (distance(after, player.melds, plan, state.settings.sevenPairs) >= closest) continue;
      // Count winning draws only when they actually clear the configured faan minimum.
      if (closest === 0 && !canDeclare(scoreHand({ concealed: after, melds: player.melds,
        winningTile: draw, seatWind: player.wind, roundWind: state.roundWind, flowers: player.flowers,
        settings: state.settings, context: { selfDraw: true } }), state.settings)) continue;
      useful += remaining;
    }
    const usefulness = useful - (hard && !fold ? choice.danger * 0.75 : 0);
    if (usefulness > bestUsefulness) { bestUsefulness = usefulness; best = [choice]; }
    else if (usefulness === bestUsefulness) best.push(choice);
  }
  return { type: 'discard', tile: pick(best, rng).tile };
}

function plannedClaim(state: GameState, seat: Seat, hard: boolean): Action {
  const pending = state.pending;
  if (pending.kind !== 'claim' || pending.seat !== seat) throw new Error('No claim for this seat');
  if (pending.options.includes('win')) return { type: 'win' };
  if (pending.options.length === 1) return { type: 'pass' };
  const player = state.players[seat];
  const plan = choosePlan(state, seat, hard);
  const current = distance(player.tiles, player.melds, plan, state.settings.sevenPairs);
  if (hard && current >= 2 && state.players.some((other, index) => index !== seat && threat(other))) {
    return { type: 'pass' };
  }
  const tile = state.claimRound!.tile;
  const candidates: { action: Action; meld: Meld }[] = [];
  if (pending.options.includes('pung')) candidates.push({ action: { type: 'pung' },
    meld: { kind: 'pung', tiles: [tile, tile, tile] } });
  if (pending.options.includes('kong')) candidates.push({ action: { type: 'kong' },
    meld: { kind: 'kong', tiles: [tile, tile, tile, tile] } });
  if (pending.options.includes('chow')) pending.chowOptions.forEach((meld, option) => {
    candidates.push({ action: { type: 'chow', option }, meld });
  });
  let best: Action = { type: 'pass' };
  let bestDistance = current;
  for (const { action, meld } of candidates) {
    if (plan.kind === 'pungs' && meld.kind === 'chow') continue;
    if (plan.kind === 'flush' && meld.tiles.some(t => t.kind === 'suit' ? t.suit !== plan.suit : plan.pure)) continue;
    const melds = [...player.melds, meld];
    if (targetFaan(state, seat, plan, melds) < state.settings.minFaan) continue;
    const used = [...meld.tiles];
    used.splice(used.findIndex(t => sameTile(t, tile)), 1);
    const rest = without(player.tiles, used);
    const next = action.type === 'kong' ? distance(rest, melds, plan, state.settings.sevenPairs)
      : Math.min(...rest.map(discard => distance(without(rest, [discard]), melds, plan, state.settings.sevenPairs)));
    const value = action.type === 'pung' && valueFaan(state, seat, tile) > 0;
    if (next < bestDistance || (value && next <= bestDistance)) {
      bestDistance = next;
      best = action;
    }
  }
  return best;
}
