import { resolveClaim, type Claim } from './claims';
import { canKong, canPung, chowOptions, winningDecompositions, type Meld } from './hand';
import { settle } from './payment';
import { canDeclare, scoreFlowerWin, scoreHand, type ScoreResult, type ScoringSettings, type WinContext } from './scoring';
import { buildTileSet, sameTile, type FlowerTile, type PlayTile, type Seat, type WindTile } from './tiles';
import { Wall } from './wall';

type Wind = WindTile['wind'];
const winds: Wind[] = ['east', 'south', 'west', 'north'];
const seats: Seat[] = [0, 1, 2, 3];
const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;

export interface Player {
  tiles: PlayTile[];
  flowers: FlowerTile[];
  melds: Meld[];
  discards: PlayTile[];
  wind: Wind;
}

export interface HandResult extends ScoreResult {
  winner: Seat | null;
  discarder: Seat | null;
  payments: [number, number, number, number];
  tiles: PlayTile[];
  melds: Meld[];
  flowers: FlowerTile[];
  context: WinContext;
  roundStartDealer: Seat;
}

export type ClaimOption = Claim['type'] | 'pass';
export type Action =
  | { type: 'discard'; tile: PlayTile }
  | { type: 'win' | 'pass' | 'pung' | 'kong' }
  | { type: 'chow'; option: number }
  | { type: 'concealedKong' | 'addedKong'; tile: PlayTile };

export type Pending =
  | { kind: 'turn'; seat: Seat; canSelfDraw: boolean; concealedKongs: PlayTile[];
      addedKongs: PlayTile[]; canFlowerWin: false }
  | { kind: 'flower'; seat: Seat; canFlowerWin: true; options: ('win' | 'pass')[] }
  | { kind: 'claim'; seat: Seat; options: ClaimOption[]; chowOptions: Meld[] }
  | { kind: 'handOver'; result: HandResult };

interface Draw {
  seat: Seat;
  replacement: boolean;
  dealing: boolean;
  kongChain: number;
}
interface ClaimRound {
  tile: PlayTile;
  discarder: Seat;
  robbingKong: boolean;
  answers: { seat: Seat; action: Action; chow?: Meld }[];
}
export interface GameState {
  dealer: Seat;
  roundWind: Wind;
  /** Pass this through nextHand/newHand so a round may start at any seat. */
  roundStartDealer: Seat;
  settings: ScoringSettings;
  players: Player[];
  wall: Wall;
  pending: Pending;
  discardCount: number;
  claimsMade: boolean;
  drawnTile: PlayTile | null;
  turnContext: WinContext;
  kongChain: number;
  dealt: number;
  drawing: Draw | null;
  claimRound: ClaimRound | null;
}

export function newHand({ dealer, roundWind, settings, rng = Math.random, roundStartDealer = dealer }: {
  dealer: Seat; roundWind: Wind; settings: ScoringSettings; rng?: () => number; roundStartDealer?: Seat;
}): GameState {
  const state: GameState = {
    dealer, roundWind, roundStartDealer, settings: { ...settings },
    players: seats.map(seat => ({ tiles: [], flowers: [], melds: [], discards: [],
      wind: winds[(seat - dealer + 4) % 4] })),
    wall: new Wall(buildTileSet(settings.flowersOn), rng),
    pending: { kind: 'turn', seat: dealer, canSelfDraw: false, concealedKongs: [],
      addedKongs: [], canFlowerWin: false },
    discardCount: 0, claimsMade: false, drawnTile: null, turnContext: {}, kongChain: 0,
    dealt: 0, drawing: null, claimRound: null,
  };
  dealNext(state);
  return state;
}

function finish(state: GameState, winner: Seat | null, discarder: Seat | null,
  score: ScoreResult = { items: [], total: 0, isLimit: false }, context: WinContext = {}): void {
  const player = winner === null ? null : state.players[winner];
  state.drawing = null;
  state.claimRound = null;
  state.pending = { kind: 'handOver', result: {
    ...score, winner, discarder,
    payments: winner === null ? [0, 0, 0, 0] : settle(winner, discarder, score.total),
    tiles: player ? [...player.tiles] : [], melds: player ? [...player.melds] : [],
    flowers: player ? [...player.flowers] : [], context, roundStartDealer: state.roundStartDealer,
  } };
}

function dealNext(state: GameState): void {
  if (state.dealt === 53) {
    offerTurn(state, state.dealer);
    return;
  }
  draw(state, { seat: ((state.dealer + state.dealt) % 4) as Seat,
    replacement: false, dealing: true, kongChain: 0 });
}

function draw(state: GameState, request: Draw): void {
  state.drawing = request;
  const player = state.players[request.seat];
  let tile = request.replacement ? state.wall.drawReplacement() : state.wall.draw();
  while (tile?.kind === 'flower') {
    player.flowers.push(tile);
    request.replacement = true;
    if (player.flowers.length === 8) {
      finish(state, request.seat, null, scoreFlowerWin(8, state.settings), { selfDraw: true });
      return;
    }
    if (player.flowers.length === 7 && canDeclare(scoreFlowerWin(7, state.settings), state.settings)) {
      state.pending = { kind: 'flower', seat: request.seat, canFlowerWin: true, options: ['win', 'pass'] };
      return;
    }
    tile = state.wall.drawReplacement();
  }
  if (!tile) {
    finish(state, null, null);
    return;
  }
  player.tiles.push(tile);
  state.drawing = null;
  state.drawnTile = tile;
  state.kongChain = request.kongChain;
  state.turnContext = { selfDraw: true, kongReplacement: request.kongChain > 0,
    doubleKongReplacement: request.kongChain >= 2, lastWallTile: state.wall.remaining === 0,
    heavenly: request.dealing && state.dealt === 52 };
  if (request.dealing) {
    state.dealt++;
    dealNext(state);
  } else offerTurn(state, request.seat);
}

function score(state: GameState, seat: Seat, tile: PlayTile, context: WinContext,
  claimed = false): ScoreResult | null {
  const player = state.players[seat];
  const concealed = claimed ? [...player.tiles, tile] : player.tiles;
  const claimedTileCompletesPair = claimed && winningDecompositions(concealed, player.melds, state.settings)
    .some(hand => hand.kind === 'standard' && sameTile(hand.pair[0], tile));
  return scoreHand({ concealed, melds: player.melds, winningTile: tile,
    seatWind: player.wind, roundWind: state.roundWind, flowers: player.flowers,
    settings: state.settings, context: { ...context, claimedTileCompletesPair } });
}

function offerTurn(state: GameState, seat: Seat): void {
  const player = state.players[seat];
  const unique = player.tiles.filter((tile, index, held) =>
    held.findIndex(candidate => sameTile(candidate, tile)) === index);
  state.pending = { kind: 'turn', seat,
    canSelfDraw: state.drawnTile !== null &&
      canDeclare(score(state, seat, state.drawnTile, state.turnContext), state.settings),
    concealedKongs: state.wall.remaining ? unique.filter(tile => canKong(player.tiles, tile, 'concealed')) : [],
    addedKongs: state.wall.remaining ? unique.filter(tile => canKong(player.tiles, tile, 'added', player.melds)) : [],
    canFlowerWin: false };
}

function claimContext(state: GameState): WinContext {
  const round = state.claimRound!;
  return { robbingKong: round.robbingKong,
    earthly: !round.robbingKong && round.discarder === state.dealer &&
      state.discardCount === 1 && !state.claimsMade };
}

function offerClaim(state: GameState): void {
  const round = state.claimRound!;
  const seat = ((round.discarder + round.answers.length + 1) % 4) as Seat;
  const player = state.players[seat];
  const options: ClaimOption[] = [];
  if (canDeclare(score(state, seat, round.tile, claimContext(state), true), state.settings)) options.push('win');
  const chows = !round.robbingKong && seat === nextSeat(round.discarder)
    ? chowOptions(player.tiles, round.tile) : [];
  if (!round.robbingKong) {
    if (canPung(player.tiles, round.tile)) options.push('pung');
    if (state.wall.remaining && canKong(player.tiles, round.tile, 'exposed')) options.push('kong');
    if (chows.length) options.push('chow');
  }
  options.push('pass');
  state.pending = { kind: 'claim', seat, options, chowOptions: chows };
}

function remove(player: Player, tile: PlayTile, count = 1): void {
  for (let n = 0; n < count; n++) {
    const index = player.tiles.findIndex(candidate => sameTile(candidate, tile));
    player.tiles.splice(index, 1);
  }
}

function replaceKong(state: GameState, seat: Seat, chain: number): void {
  state.claimsMade = true;
  state.claimRound = null;
  draw(state, { seat, replacement: true, dealing: false, kongChain: chain });
}

function resolve(state: GameState): void {
  const round = state.claimRound!;
  const claims: Claim[] = round.answers.flatMap(({ seat, action }) =>
    action.type === 'win' || action.type === 'pung' || action.type === 'kong' || action.type === 'chow'
      ? [{ seat, type: action.type }] : []);
  const chosen = resolveClaim(round.tile, round.discarder, claims);
  if (chosen?.type === 'win') {
    const context = claimContext(state);
    const winScore = score(state, chosen.seat, round.tile, context, true)!;
    context.claimedTileCompletesPair = winningDecompositions(
      [...state.players[chosen.seat].tiles, round.tile], state.players[chosen.seat].melds, state.settings,
    ).some(hand => hand.kind === 'standard' && sameTile(hand.pair[0], round.tile));
    if (round.robbingKong) remove(state.players[round.discarder], round.tile);
    else state.players[round.discarder].discards.pop();
    state.players[chosen.seat].tiles.push(round.tile);
    finish(state, chosen.seat, round.discarder, winScore, context);
    return;
  }
  if (round.robbingKong) {
    const player = state.players[round.discarder];
    const index = player.melds.findIndex(set => set.kind === 'pung' && !set.concealed && sameTile(set.tiles[0], round.tile));
    const pung = player.melds[index];
    remove(player, round.tile);
    player.melds[index] = { kind: 'kong', tiles: [...pung.tiles, round.tile] as [PlayTile, PlayTile, PlayTile, PlayTile] };
    replaceKong(state, round.discarder, state.kongChain + 1);
    return;
  }
  state.claimRound = null;
  if (!chosen) {
    draw(state, { seat: nextSeat(round.discarder), replacement: false, dealing: false, kongChain: 0 });
    return;
  }
  const player = state.players[chosen.seat];
  state.players[round.discarder].discards.pop();
  state.claimsMade = true;
  if (chosen.type === 'chow') {
    const meld = round.answers.find(answer => answer.seat === chosen.seat)!.chow!;
    for (const tile of meld.tiles) if (!sameTile(tile, round.tile)) remove(player, tile);
    player.melds.push(meld);
  } else {
    const count = chosen.type === 'kong' ? 3 : 2;
    remove(player, round.tile, count);
    player.melds.push(chosen.type === 'kong'
      ? { kind: 'kong', tiles: [round.tile, round.tile, round.tile, round.tile] }
      : { kind: 'pung', tiles: [round.tile, round.tile, round.tile] });
  }
  if (chosen.type === 'kong') replaceKong(state, chosen.seat, 1);
  else {
    state.drawnTile = null;
    state.turnContext = {};
    state.kongChain = 0;
    offerTurn(state, chosen.seat);
  }
}

/** Mutates and returns state; only an offered decision from the pending seat is accepted. */
export function act(state: GameState, seat: Seat, action: Action): GameState {
  const pending = state.pending;
  if (pending.kind === 'handOver' || pending.seat !== seat) throw new Error('No decision for this seat');
  if (pending.kind === 'flower') {
    if (action.type === 'win') finish(state, seat, null, scoreFlowerWin(7, state.settings), { selfDraw: true });
    else if (action.type === 'pass') draw(state, state.drawing!);
    else throw new Error('Illegal flower decision');
  } else if (pending.kind === 'claim') {
    if (!pending.options.includes(action.type as ClaimOption)) throw new Error('Illegal claim');
    const chow = action.type === 'chow' ? pending.chowOptions[action.option] : undefined;
    if (action.type === 'chow' && !chow) throw new Error('Illegal chow');
    state.claimRound!.answers.push({ seat, action, chow });
    if (state.claimRound!.answers.length === 3) resolve(state);
    else offerClaim(state);
  } else {
    const player = state.players[seat];
    if (action.type === 'win' && pending.canSelfDraw) {
      finish(state, seat, null, score(state, seat, state.drawnTile!, state.turnContext)!, state.turnContext);
    } else if (action.type === 'discard' && player.tiles.some(tile => sameTile(tile, action.tile))) {
      remove(player, action.tile);
      player.discards.push(action.tile);
      state.discardCount++;
      state.claimRound = { tile: action.tile, discarder: seat, robbingKong: false, answers: [] };
      offerClaim(state);
    } else if (action.type === 'concealedKong' && pending.concealedKongs.some(tile => sameTile(tile, action.tile))) {
      remove(player, action.tile, 4);
      player.melds.push({ kind: 'kong', tiles: [action.tile, action.tile, action.tile, action.tile], concealed: true });
      replaceKong(state, seat, state.kongChain + 1);
    } else if (action.type === 'addedKong' && pending.addedKongs.some(tile => sameTile(tile, action.tile))) {
      state.claimRound = { tile: action.tile, discarder: seat, robbingKong: true, answers: [] };
      offerClaim(state);
    } else throw new Error('Illegal turn decision');
  }
  return state;
}

export function nextHand(result: Pick<HandResult, 'winner' | 'roundStartDealer'>, dealer: Seat, roundWind: Wind): {
  dealer: Seat; roundWind: Wind; roundStartDealer: Seat;
} {
  const next = result.winner === null || result.winner === dealer ? dealer : nextSeat(dealer);
  const advanced = next !== dealer && next === result.roundStartDealer;
  return { dealer: next, roundWind: advanced ? winds[(winds.indexOf(roundWind) + 1) % 4] : roundWind,
    roundStartDealer: result.roundStartDealer };
}
