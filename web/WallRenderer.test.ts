/**
 * Wall outline geometry (Property 39: wall geometry depends only on tiles).
 */
import { describe, it, expect } from 'vitest';
import { computeWallOutline, WALL_INSET } from './WallRenderer.js';
import { generateMaze, TILE_SIZE } from '@core';
import type { TileState } from '@core';

const W: TileState = 'wall';
const E: TileState = 'empty';

describe('computeWallOutline', () => {
  it('outlines a single wall tile as an inset square', () => {
    const edges = computeWallOutline([
      [E, E, E],
      [E, W, E],
      [E, E, E],
    ]);
    expect(edges).toHaveLength(4);
    const lo = TILE_SIZE + WALL_INSET;
    const hi = 2 * TILE_SIZE - WALL_INSET;
    for (const e of edges) {
      for (const v of [e.x1, e.y1, e.x2, e.y2]) expect([lo, hi]).toContain(v);
    }
  });

  it('draws a wall block as one outline without inner seams', () => {
    // 2x2 block: 8 exposed sides, no edges between the block's own tiles.
    const edges = computeWallOutline([
      [E, E, E, E],
      [E, W, W, E],
      [E, W, W, E],
      [E, E, E, E],
    ]);
    expect(edges).toHaveLength(8);
    const inner = TILE_SIZE * 2; // the line between the block's tiles
    expect(edges.some((e) => e.x1 === inner && e.x2 === inner)).toBe(false);
    expect(edges.some((e) => e.y1 === inner && e.y2 === inner)).toBe(false);
  });

  it('does not outline the outside of the grid border', () => {
    const edges = computeWallOutline([
      [W, W, W],
      [W, E, W],
      [W, W, W],
    ]);
    // Only the 4 sides facing the centre tile.
    expect(edges).toHaveLength(4);
  });

  it('is deterministic and depends only on the tiles', () => {
    const m = generateMaze({ seed: 3, cols: 28, rows: 31, complexity: 0.4, pelletCount: 4 });
    expect(computeWallOutline(m.tiles)).toEqual(computeWallOutline(m.tiles.map((r) => [...r])));
  });
});
