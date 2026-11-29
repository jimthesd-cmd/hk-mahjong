import { expect, it } from 'vitest';
import { buildTileSet } from './tiles';

it('builds 144 tiles with flowers and 136 without flowers', () => {
  expect(buildTileSet()).toHaveLength(144);
  expect(buildTileSet(false)).toHaveLength(136);
});
