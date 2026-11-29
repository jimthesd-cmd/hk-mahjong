import type { FlowerTile, PlayTile, Seat } from './tiles';
import { Wall } from './wall';

/** A seat's playable tiles and separately collected flowers. */
export interface DealtHand {
  tiles: PlayTile[];
  flowers: FlowerTile[];
}

/** Returns seats 0–3; undefined means the wall ran out during the deal. */
export function deal(wall: Wall, dealer: Seat): DealtHand[] | undefined {
  const hands: DealtHand[] = Array.from({ length: 4 }, () => ({ tiles: [], flowers: [] }));
  function drawFor(seat: number): boolean {
    let tile = wall.draw();
    while (tile?.kind === 'flower') {
      hands[seat].flowers.push(tile);
      tile = wall.drawReplacement();
    }
    if (!tile) return false;
    hands[seat].tiles.push(tile);
    return true;
  }
  for (let round = 0; round < 13; round++) {
    for (let offset = 0; offset < 4; offset++) {
      if (!drawFor((dealer + offset) % 4)) return undefined;
    }
  }
  return drawFor(dealer) ? hands : undefined;
}
