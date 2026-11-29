import type { Tile } from './tiles';

/** Shuffled wall; normal draws use the front and replacements use the back. */
export class Wall {
  private readonly tiles: Tile[];
  private front = 0;
  private back: number;

  constructor(tiles: readonly Tile[], rng: () => number = Math.random) {
    this.tiles = [...tiles];
    for (let i = this.tiles.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [this.tiles[i], this.tiles[j]] = [this.tiles[j], this.tiles[i]];
    }
    this.back = this.tiles.length - 1;
  }

  get remaining(): number { return this.back - this.front + 1; }

  draw(): Tile | undefined {
    return this.remaining > 0 ? this.tiles[this.front++] : undefined;
  }

  drawReplacement(): Tile | undefined {
    return this.remaining > 0 ? this.tiles[this.back--] : undefined;
  }
}
