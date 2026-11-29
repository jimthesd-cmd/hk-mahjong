import { winningDecompositions, type Meld, type WinOptions } from './hand';
import type { PlayTile, Seat } from './tiles';

/** A legal claim offered by a seat; chow adjacency is checked during resolution. */
export interface Claim { seat: Seat; type: 'win' | 'pung' | 'kong' | 'chow' }
/** Selected claim together with the discarded tile. */
export interface ResolvedClaim extends Claim { tile: PlayTile }
/** A seat's hand and declared sets for checking whether an added kong can be robbed. */
export interface ClaimHand { seat: Seat; tiles: readonly PlayTile[]; melds?: readonly Meld[] }

function distance(seat: Seat, discarder: Seat): number {
  return (seat - discarder + 4) % 4;
}

export function resolveClaim(
  discard: PlayTile, discarder: Seat, claims: readonly Claim[],
): ResolvedClaim | undefined {
  const priority = { win: 3, pung: 2, kong: 2, chow: 1 };
  const winner = claims.filter(claim => claim.seat !== discarder &&
    (claim.type !== 'chow' || distance(claim.seat, discarder) === 1))
    .sort((a, b) => priority[b.type] - priority[a.type] ||
      distance(a.seat, discarder) - distance(b.seat, discarder))[0];
  return winner ? { ...winner, tile: discard } : undefined;
}

export function robKongWinners(
  tile: PlayTile, declarer: Seat, hands: readonly ClaimHand[], options: WinOptions = {},
): Seat[] {
  return hands.filter(hand => hand.seat !== declarer &&
    winningDecompositions([...hand.tiles, tile], hand.melds ?? [], options).length > 0)
    .map(hand => hand.seat)
    .sort((a, b) => distance(a, declarer) - distance(b, declarer));
}
