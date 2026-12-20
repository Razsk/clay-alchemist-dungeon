/**
 * Multi-floor Claymation Dungeon layouts on the exact 2.0m tile grid.
 * Delegates to the seeded Wave Function Collapse (WFC) dungeon generator in wfcDungeon.js.
 * Grid origin (0,0) top-left -> Three.js world centered: x = (tx - W/2 + 0.5)*TILE_SIZE, z = (tz - H/2 + 0.5)*TILE_SIZE.
 * Walkable floor surface strictly y = 0.0m.
 */
import { generateWfcFloor, incrementSeedForFloor } from './wfcDungeon.js';

export const TILE_SIZE = 2.0;
export { incrementSeedForFloor };

export function createFloorLayout(floorNum = 1, seed = null, options = {}) {
  return generateWfcFloor(floorNum, seed, options);
}
